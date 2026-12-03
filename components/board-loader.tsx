"use client";

import { useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Board } from "@/components/board";
import { StatusFilterSelect } from "@/components/status-filter";
import { SearchInput } from "@/components/search-input";
import { hiddenImportNotice, hiddenNotice } from "@/lib/hidden-notice";
import { searchCards, searchTerm } from "@/lib/search-cards";
import { filterCards, parseFilter, visibleStatuses } from "@/lib/filter-cards";
import { CardForm } from "@/components/card-form";
import { DeleteConfirm } from "@/components/delete-confirm";
import { restoreFocus } from "@/components/restore-focus";
import { ExportButton } from "@/components/export-button";
import { CsvImport } from "@/components/csv-import";
import { BackupControls } from "@/components/backup-controls";
import { StatsHeader } from "@/components/stats-header";
import { BrowserImport } from "@/components/browser-import";
import { toIsoDate } from "@/lib/overdue";
import {
  CardChangedError,
  CardNotFoundError,
  getCardStore,
  NewerDataError,
  UnreadableDataError,
  type Card,
  type CardEdits,
  type CardWithHistory,
  type Status,
} from "@/lib/storage";

type OpenDialog =
  | { type: "create" }
  // The card as the board showed it when the dialog opened.
  | { type: "edit"; card: CardWithHistory }
  | { type: "delete"; card: Card };

// What to tell the user about a failed storage call. `changed` says what a
// CardChangedError means for this change.
function describe(error: unknown, fallback: string, changed = fallback): string {
  if (error instanceof CardNotFoundError) {
    return "This card is no longer saved. It may have been deleted in another browser or tab. Nothing was saved.";
  }
  if (error instanceof CardChangedError) return changed;
  if (error instanceof UnreadableDataError) {
    return "The saved cards could not be read. Nothing was changed, and they are still stored. Download backup saves them as they are. Then restore a backup, or start an empty board.";
  }
  return error instanceof NewerDataError
    ? "The saved cards were written by a newer version of this app. Nothing was changed. Reload the page. Download backup saves them as they are."
    : fallback;
}

// A dialog is open, including those that other components manage.
const inDialog = () => !!document.querySelector('[aria-modal="true"]');

const moveKey = (id: string) => `move ${id}`;

// A tab left open past midnight has an old date. Check it again when the tab is
// shown. Only a new date renders, and focus stays where it is.
function onTabShown(check: () => void) {
  document.addEventListener("visibilitychange", check);
  return () => document.removeEventListener("visibilitychange", check);
}

const currentDay = () => toIsoDate(new Date());

const LOAD_FAILED =
  "Could not load your saved cards. Check your connection, then reload the page.";

// Ignores a change while one with the same key is still running, so a double
// click or a repeated Enter sends it once. `running` holds the keys, to mark
// the controls.
function useInFlight() {
  // A ref, because a second click can come before the next render.
  const keys = useRef(new Set<unknown>());
  const [running, setRunning] = useState<ReadonlySet<unknown>>(new Set());
  async function once(key: unknown, change: () => Promise<void>) {
    if (keys.current.has(key)) return;
    keys.current.add(key);
    setRunning(new Set(keys.current));
    try {
      await change();
    } finally {
      keys.current.delete(key);
      setRunning(new Set(keys.current));
    }
  }
  return { running, once };
}

// Browser-only: reads the cards after mount and when they change in another
// browser or tab, renders the board, and handles moving cards and the add,
// edit and delete dialogs.
export function BoardLoader() {
  // undefined until storage has been read.
  const [cards, setCards] = useState<CardWithHistory[]>();
  // Stored entries left off the board because they are not valid cards.
  const [skipped, setSkipped] = useState(0);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [movedId, setMovedId] = useState<string>();
  // A failed load replaces the board. A failed change is shown where it was made.
  const [loadError, setLoadError] = useState("");
  // The stored data is in no shape this app can read, so it may be replaced
  // with an empty board.
  const [unreadable, setUnreadable] = useState(false);
  const [actionError, setActionError] = useState("");
  const { running, once } = useInFlight();
  // Failed changes shown on the page, each with its card as it was before the
  // change: every failed move, and a save or delete whose dialog was closed
  // before the answer came.
  const [lateErrors, setLateErrors] = useState<
    {
      key: string;
      card: Card;
      message: string;
      fromMove: boolean;
      // The card was changed elsewhere, so a read board shows where it is.
      boardHasIt?: boolean;
    }[]
  >([]);
  // The dialog open now, for a write that answers after its own was closed.
  const openDialog = useRef<OpenDialog | null>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const filterSelect = useRef<HTMLSelectElement>(null);
  // Null outside a Next.js router, as in most component tests.
  const params = useSearchParams();
  const filter = parseFilter(params?.get("status"));
  const query = params?.get("q") ?? "";
  const term = searchTerm(query);
  const statuses = visibleStatuses(filter);
  // Empty on the server, which does not know the user's day.
  const today = useSyncExternalStore(onTabShown, currentDay, () => "");
  // Says why a saved card is not shown when the filter or search hides it.
  const [notice, setNotice] = useState("");
  // A filter or search change remounts cards. Forget the last move and the
  // notice, so a remounted card does not pull focus away from the control.
  const view = JSON.stringify([filter, term]);
  const [shownView, setShownView] = useState(view);
  if (view !== shownView) {
    setShownView(view);
    setMovedId(undefined);
    setNotice("");
    setActionError("");
  }

  // Only the latest read is applied.
  const latestRead = useRef(0);
  const newestRead = useRef<{
    read: number;
    result: Promise<CardWithHistory[] | undefined>;
  }>(null);
  // What had focus before a change from elsewhere was rendered.
  const focused = useRef<HTMLElement>(null);

  // Bumped by each change from elsewhere, so that it always renders and the
  // focus noted above is used then, not at some later render.
  const [, setExternalChanges] = useState(0);

  // Reads the cards again. A successful read also ends an earlier failure.
  // Returns the cards read, or undefined when the read failed. When a later
  // read took its place, waits for that one and returns what it returns, so a
  // caller goes on only once the board is as new as its own change.
  const refresh = useCallback((external = false): Promise<
    CardWithHistory[] | undefined
  > => {
    const read = ++latestRead.current;
    // Nothing, if no later read was started: the board is gone.
    const later = () =>
      newestRead.current?.read === read
        ? undefined
        : newestRead.current?.result;
    const run = async () => {
      try {
        const { cards: next, unreadable: invalid } =
          await getCardStore().readBoard();
        if (read !== latestRead.current) return later();
        if (external) {
          focused.current = document.activeElement as HTMLElement | null;
          // A card moved here earlier must not take focus if it mounts again.
          setMovedId(undefined);
          setExternalChanges((count) => count + 1);
        }
        setCards(next);
        setSkipped(invalid);
        setLoadError("");
        setUnreadable(false);
        return next;
      } catch (error) {
        if (read !== latestRead.current) return later();
        if (external) {
          focused.current = document.activeElement as HTMLElement | null;
          setExternalChanges((count) => count + 1);
        }
        const failed = describe(error, LOAD_FAILED);
        setLoadError(failed);
        // A move that failed for the same reason would repeat this message, and
        // still show it after the board is repaired.
        setLateErrors((earlier) =>
          earlier.filter((late) => !(late.fromMove && late.message === failed)),
        );
        setUnreadable(error instanceof UnreadableDataError);
      }
    };
    const result = run();
    newestRead.current = { read, result };
    return result;
  }, []);

  useEffect(() => {
    const reads = latestRead;
    let stop: (() => void) | undefined;
    try {
      stop = getCardStore().subscribe(async () => {
        await refresh(true);
      });
    } catch {
      // The read below reports why storage cannot be used.
    }
    // Deferred, because lint rejects a call that sets state inside the effect.
    Promise.resolve().then(() => refresh());
    return () => {
      stop?.();
      reads.current++;
    };
  }, [refresh]);

  // The change may have removed or disabled what had focus.
  useLayoutEffect(() => {
    const element = focused.current;
    focused.current = null;
    if (element && element !== document.body) restoreFocus(element);
  });

  // A failed re-read removes the board and what had focus, so focus the message.
  // Focus that is still on a usable control stays there.
  const loaded = cards !== undefined;
  useEffect(() => {
    const active = document.activeElement;
    const lost =
      !active || active === document.body || active.matches(":disabled");
    if (loadError && loaded && !dialog && lost) alert.current?.focus();
  }, [loadError, loaded, dialog]);

  function open(next: OpenDialog | null) {
    openDialog.current = next;
    setActionError("");
    // Kept on close, so that it can be read behind no dialog.
    if (next) setLateErrors([]);
    setDialog(next);
  }

  const close = () => open(null);

  // Runs one write. False, with the failure reported, when it failed.
  async function write(
    change: () => Promise<void>,
    report: (error: unknown) => void,
  ) {
    setActionError("");
    try {
      await change();
      return true;
    } catch (error) {
      report(error);
      // The stored data changed elsewhere, or into something this app cannot
      // read. Read it again, so the board shows what is stored now, or the
      // message and its recovery steps.
      if (
        error instanceof UnreadableDataError ||
        error instanceof NewerDataError ||
        error instanceof CardChangedError ||
        error instanceof CardNotFoundError
      ) {
        await refresh();
      }
      return false;
    }
  }

  // Shows a failure on the page, naming the card.
  const addLate = (
    card: Card,
    message: string,
    fromMove: boolean,
    boardHasIt?: boolean,
  ) => {
    const key = crypto.randomUUID();
    const late = { key, card, message, fromMove, boardHasIt };
    setLateErrors((earlier) => [...earlier, late]);
  };

  // Where the failure of a dialog's write is shown: in that dialog while it is
  // open. After that, on the page.
  const reportFrom =
    (
      from: OpenDialog | null,
      card: Card,
      failure: string,
      changed: string,
      changedAfterClose: string,
    ) =>
    (error: unknown) => {
      if (openDialog.current === from) {
        setActionError(describe(error, failure, changed));
      } else {
        addLate(card, describe(error, failure, changedAfterClose), false);
      }
    };

  // A write that answers late must not close a dialog opened since.
  const closeIfOpen = (from: OpenDialog | null) => {
    if (openDialog.current === from) close();
  };

  // The card as the board shows it now.
  const shown = (id: string) => cards?.find((c) => c.id === id);

  async function saveCard(card: Card, edits?: CardEdits) {
    // An edit changes only fields that still hold what the form opened with.
    const base = dialog?.type === "edit" ? dialog.card : undefined;
    const failure = "Could not save the card. Check your connection and try again.";
    const saved = await write(
      () =>
        edits && base
          ? getCardStore().updateCard(card.id, edits, base)
          : getCardStore().addCard(card),
      reportFrom(
        dialog,
        // An edit's new values are not saved, so they do not name the card.
        base ?? card,
        failure,
        base
          ? "This card was changed elsewhere after you opened it. Nothing was saved. Cancel, then open the card again to see the change."
          : "Could not save the card. Reload the page and try again.",
        base
          ? "This card was changed elsewhere. Nothing was saved."
          : "Could not save the card. Reload the page and try again.",
      ),
    );
    if (!saved) return;
    const now = (await refresh())?.find((c) => c.id === card.id);
    // An edit saves only the changed fields. The rest, such as the status, may
    // have been changed elsewhere, so say where the card is now. Without a
    // fresh read, they are as the board last read them.
    const result =
      now ??
      (edits
        ? { ...(cards?.find((c) => c.id === card.id) ?? card), ...edits }
        : card);
    setNotice(hiddenNotice(result, statuses, term, !!edits));
    closeIfOpen(dialog);
  }

  // Keyed by the open dialog: a form opened after Cancel can still be saved.
  const save = (card: Card, edits?: CardEdits) =>
    once(dialog, () => saveCard(card, edits));

  async function removeCard(card: Card) {
    const failure = "Could not delete the card. Check your connection and try again.";
    const removed = await write(
      () => getCardStore().deleteCard(card.id, shown(card.id) ?? card),
      reportFrom(
        dialog,
        card,
        failure,
        "This card was changed elsewhere. Nothing was deleted. Check the card as it is now, then delete it again if you still want to.",
        "This card was changed elsewhere. Nothing was deleted.",
      ),
    );
    if (!removed) return;
    await refresh();
    closeIfOpen(dialog);
  }

  const remove = (card: Card) => once(dialog, () => removeCard(card));

  async function sendMove(id: string, status: Status) {
    const card = shown(id);
    if (!card) return;
    // This move supersedes an earlier failed move of the same card, and no
    // other failure.
    setLateErrors((earlier) =>
      earlier.filter((late) => !(late.fromMove && late.card.id === id)),
    );
    const failure =
      "Could not move the card. Check your connection, or reload the page to check that the card is still there.";
    const changed =
      "This card was moved or changed elsewhere. Nothing was moved.";
    const moved = await write(
      () => getCardStore().moveCard(id, status, card.status),
      // A move has no dialog of its own, so its failure goes on the page, named.
      // This card's next move clears it, as do opening the add, edit or delete
      // dialog, a CSV import and a restore. A failed read of the board removes
      // it when it only repeats that read's message.
      (error) =>
        addLate(
          card,
          describe(error, failure, changed),
          true,
          error instanceof CardChangedError,
        ),
    );
    if (!moved) return;
    setMovedId(id);
    // The card is about to leave the view, so give focus a place to go, unless
    // a dialog has it.
    if (!statuses.includes(status) && !inDialog()) filterSelect.current?.focus();
    await refresh();
  }

  // The menu and drag and drop both end up here. Keyed by card: until this move
  // is read back, another one would start from the column the card has left.
  const moveCard = (id: string, status: Status) =>
    once(moveKey(id), () => sendMove(id, status));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <button
          type="button"
          data-focus-fallback
          disabled={!!loadError}
          onClick={() => open({ type: "create" })}
          className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          Add card
        </button>
        <StatusFilterSelect ref={filterSelect} value={filter} />
        <SearchInput value={query} />
        <ExportButton cards={loadError ? [] : (cards ?? [])} />
        <CsvImport
          disabled={!!loadError}
          onImported={async (added) => {
            // A message about an earlier change no longer applies.
            setLateErrors([]);
            await refresh();
            setNotice(hiddenImportNotice(added, statuses, term));
          }}
          onUnusable={async () => {
            await refresh();
          }}
        />
        <BackupControls
          canReset={unreadable}
          onRestored={async () => {
            // A change that failed before the restore no longer applies.
            setLateErrors([]);
            await refresh();
          }}
        />
      </div>
      <p
        role="status"
        aria-label="Filter notice"
        className="text-sm text-zinc-600 not-empty:mb-4 dark:text-zinc-400"
      >
        {notice}
      </p>
      <p
        role="status"
        aria-label="Storage warning"
        className="text-sm text-red-600 not-empty:mb-4 dark:text-red-400"
      >
        {!loadError && skipped > 0 &&
          `Saved cards that could not be read: ${skipped}. They are not shown or in the CSV export, but are still stored and in Download backup.`}
      </p>
      <p role="status" aria-label="Move progress" className="sr-only">
        {cards
          ?.filter((card) => running.has(moveKey(card.id)))
          .map((card) => `Moving ${card.company}, ${card.role}. `)}
      </p>
      {loadError && (
        <p
          role="alert"
          ref={alert}
          tabIndex={-1}
          // Takes focus when Add card, the usual fallback, is turned off.
          data-focus-fallback
          className="mb-4 text-sm text-red-600 dark:text-red-400">
          {loadError}
        </p>
      )}
      {lateErrors.map(({ key, card, message, boardHasIt }) => {
        // Named as the board has it now, if it is still there.
        const { company, role } = shown(card.id) ?? card;
        return (
          <p
            key={key}
            role="alert"
            className="mb-4 text-sm text-red-600 dark:text-red-400"
          >
            {company}, {role}: {message}
            {boardHasIt && !loadError && " The board now shows where it is."}
          </p>
        );
      })}
      <BrowserImport
        board={
          loadError || !cards
            ? "unknown"
            : cards.length === 0 && skipped === 0
              ? "empty"
              : "has-cards"
        }
        onImported={async () => {
          await refresh();
        }}
      />
      {!loadError && cards?.length === 0 && (
        <div className="mb-4 rounded-lg border border-dashed border-zinc-300 p-4 text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
          <p className="mb-2">
            Track each job you are interested in, from saved to offer.
          </p>
          <button
            type="button"
            onClick={() => open({ type: "create" })}
            className="font-medium text-zinc-900 underline dark:text-zinc-50"
          >
            Add your first card
          </button>
        </div>
      )}
      <StatsHeader cards={cards} failed={!!loadError} skipped={skipped} />
      {!loadError && (
        <Board
          cards={searchCards(filterCards(cards ?? [], filter), term)}
          statuses={statuses}
          loading={!cards}
          onMove={moveCard}
          isMoving={(id) => running.has(moveKey(id))}
          movedId={movedId}
          today={today}
          onEdit={(card) =>
            open({ type: "edit", card: shown(card.id) ?? { ...card, history: [] } })
          }
          onDelete={(card) => open({ type: "delete", card })}
        />
      )}
      {(dialog?.type === "create" || dialog?.type === "edit") && (
        <CardForm
          card={dialog.type === "edit" ? dialog.card : undefined}
          // The latest read, so a move made elsewhere shows while it is open.
          current={
            dialog.type === "edit"
              ? (shown(dialog.card.id) ?? dialog.card)
              : undefined
          }
          error={actionError}
          saving={running.has(dialog)}
          onSave={save}
          onInvalid={() => setActionError("")}
          onCancel={close}
        />
      )}
      {dialog?.type === "delete" && (
        <DeleteConfirm
          card={cards?.find((c) => c.id === dialog.card.id) ?? dialog.card}
          error={actionError}
          deleting={running.has(dialog)}
          onConfirm={() => remove(dialog.card)}
          onCancel={close}
        />
      )}
    </>
  );
}
