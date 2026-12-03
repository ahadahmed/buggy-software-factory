"use client";

import { useEffect, useRef, useState } from "react";
import { saveFile } from "@/components/save-file";
import {
  MAX_BACKUP_BYTES,
  MAX_CARDS,
  describeCard,
  lengthProblem,
  pronounFor,
} from "@/lib/card-schema";
import { toIsoDate } from "@/lib/overdue";
import {
  DataChangedError,
  getCardStore,
  hideBrowserCards,
  markBrowserCardsImported,
  readBrowserCards,
  type BrowserCards,
  type Card,
} from "@/lib/storage";
import { backupSizeProblem } from "@/lib/storage/backup";

const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const DOWNLOAD = "Download this browser's cards";
const KEEP = `Use ${DOWNLOAD} to keep them as a backup file.`;
// For cards whose download Restore backup would refuse.
const TOO_LARGE = `These cards are too large to import or restore in this app (the limit is about ${(MAX_BACKUP_BYTES / 1000).toLocaleString("en-US")} KB). The download is a copy to keep, or to split by hand.`;

// Why these cards cannot go to the shared board as they are, or null.
// `restorable` says whether Restore backup takes the downloaded file's size.
function importProblem(cards: Card[], restorable: boolean): string | null {
  if (cards.length > MAX_CARDS) {
    return `This browser has ${count(cards.length, "card", "cards")}, and the shared board keeps at most ${count(MAX_CARDS, "card", "cards")}.`;
  }
  for (const [index, card] of cards.entries()) {
    const problem = lengthProblem(card);
    if (problem) {
      const next = restorable
        ? `Shorten ${pronounFor(problem)} in the downloaded file, then use Restore backup.`
        : TOO_LARGE;
      return `Card ${index + 1} in this browser (${describeCard(card)}) has ${problem}, the most the shared board keeps. ${next}`;
    }
  }
  // The import is one server action: the card list as JSON, in UTF-8.
  const bytes = new TextEncoder().encode(JSON.stringify(cards)).length;
  return bytes > MAX_BACKUP_BYTES ? TOO_LARGE : null;
}

type FocusTarget = "notice" | "alert" | "import";

// Tells this browser's user about the cards it kept before the shared
// database. While the shared board is empty they can be imported; either way
// they can be downloaded as a file. The browser's copy is never changed.
export function BrowserImport({
  board,
  onImported,
}: {
  // What the shared board holds, or "unknown" while it is not read.
  board: "empty" | "has-cards" | "unknown";
  // Called after an import, or a refused one, to read the cards again.
  onImported: () => Promise<void>;
}) {
  // undefined until this browser's storage has been read.
  const [found, setFound] = useState<BrowserCards | null>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  // A new object for each request, so the same target can be asked twice.
  const [focusRequest, setFocusRequest] = useState<{ target: FocusTarget }>();
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const importRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Deferred, because lint rejects a call that sets state inside the effect.
    Promise.resolve().then(() => setFound(readBrowserCards()));
  }, []);

  // After the render that shows it, so the element exists and is enabled.
  useEffect(() => {
    if (!focusRequest) return;
    const targets = { notice: noticeRef, alert: alertRef, import: importRef };
    targets[focusRequest.target].current?.focus();
  }, [focusRequest]);

  const focus = (target: FocusTarget) => setFocusRequest({ target });

  // The download is larger than the card list sent by an import, so it can be
  // too large to restore while the import is not.
  const restorable =
    !found?.readable || backupSizeProblem(found.download) === null;

  async function importCards() {
    if (!found?.readable) return;
    setNotice("");
    const problem = importProblem(found.cards, restorable);
    if (problem) {
      setError(
        `Nothing was imported. ${problem} The cards in this browser are unchanged. ${KEEP}`,
      );
      focus("alert");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await getCardStore().importCards(found.cards);
    } catch (failure) {
      setBusy(false);
      if (failure instanceof DataChangedError) {
        setError(
          `Cards were added to the shared board meanwhile, so nothing was imported. The cards in this browser are unchanged. ${KEEP}`,
        );
        // Show the cards that are there now.
        await onImported();
        focus("alert");
      } else {
        setError(
          "Could not import the cards. Nothing was imported, and the cards in this browser are unchanged. Check your connection and try again.",
        );
        focus("import");
      }
      return;
    }
    markBrowserCardsImported();
    setFound(null);
    setBusy(false);
    setNotice(
      `Imported ${count(found.cards.length, "card", "cards")} from this browser. They are also still stored in this browser.`,
    );
    await onImported();
    focus("notice");
  }

  function download() {
    if (!found) return;
    const day = toIsoDate(new Date());
    if (found.readable) {
      saveFile(found.download, `job-cards-browser-${day}.json`, "application/json");
    } else {
      saveFile(found.download, `job-cards-browser-raw-${day}.txt`, "text/plain");
    }
  }

  function hide() {
    hideBrowserCards();
    setFound(null);
    setError("");
    setNotice(
      "The cards from the earlier version are still stored in this browser. This message will not be shown here again.",
    );
    focus("notice");
  }

  const button =
    "rounded-md border border-zinc-300 px-3 py-1.5 disabled:opacity-50 dark:border-zinc-700";
  const cards = found?.readable ? found.cards.length : 0;

  return (
    <>
      <p
        ref={noticeRef}
        tabIndex={-1}
        role="status"
        aria-label="Import notice"
        className="text-sm text-zinc-600 not-empty:mb-4 dark:text-zinc-400"
      >
        {notice}
      </p>
      {board !== "unknown" && found && (
        <div className="mb-4 rounded-lg border border-zinc-300 p-4 text-sm text-zinc-700 dark:border-zinc-700 dark:text-zinc-300">
          <p className="mb-2">
            {found.readable ? (
              <>
                This browser has {count(cards, "card", "cards")} saved by an
                earlier version of this app, before cards were shared between
                browsers.
                {found.unreadable > 0 &&
                  ` ${count(found.unreadable, "other saved entry", "other saved entries")} could not be read and will not be imported.`}{" "}
                {board === "empty"
                  ? "Importing copies them to the shared board and leaves this browser's copy as it is."
                  : `The shared board already has cards, so they cannot be imported. They are still stored in this browser. ${
                      restorable
                        ? "Download them to keep a copy: Restore backup can load that file, but it replaces every card on the shared board."
                        : TOO_LARGE
                    }`}
              </>
            ) : (
              <>
                This browser has cards saved by an earlier version of this app,
                but they cannot be read, so they cannot be imported. They are
                still in this browser&apos;s storage, and can be downloaded as
                they are.
              </>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            {board === "empty" && found.readable && cards > 0 && (
              <button
                ref={importRef}
                type="button"
                disabled={busy}
                onClick={importCards}
                className="rounded-md bg-zinc-900 px-3 py-1.5 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
              >
                Import {count(cards, "card", "cards")} from this browser
              </button>
            )}
            <button type="button" onClick={download} className={button}>
              {DOWNLOAD}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={hide}
              className={button}
            >
              Hide this message
            </button>
          </div>
        </div>
      )}
      {error && (
        <p
          ref={alertRef}
          tabIndex={-1}
          role="alert"
          className="mb-4 text-sm text-red-600 dark:text-red-400"
        >
          {error}
        </p>
      )}
    </>
  );
}
