"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Board } from "@/components/board";
import { StatusFilterSelect } from "@/components/status-filter";
import { filterCards, parseFilter, visibleStatuses } from "@/lib/filter-cards";
import { CardForm } from "@/components/card-form";
import { DeleteConfirm } from "@/components/delete-confirm";
import { ExportButton } from "@/components/export-button";
import { toIsoDate } from "@/lib/overdue";
import { getCardStore, type Card, type Status } from "@/lib/storage";

type OpenDialog =
  | { type: "create" }
  | { type: "edit"; card: Card }
  | { type: "delete"; card: Card };

// Browser-only: reads cards from storage after mount, renders the board, and
// handles moving cards and the add, edit and delete dialogs.
export function BoardLoader() {
  // undefined until storage has been read.
  const [cards, setCards] = useState<Card[]>();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [movedId, setMovedId] = useState<string>();
  const addButton = useRef<HTMLButtonElement>(null);
  const filterSelect = useRef<HTMLSelectElement>(null);
  // Null outside a Next.js router, as in most component tests.
  const filter = parseFilter(useSearchParams()?.get("status"));
  const statuses = visibleStatuses(filter);
  // Says where a new card went when the filter hides it.
  const [notice, setNotice] = useState("");
  // A filter change remounts columns. Forget the last move and the notice, so
  // a remounted card does not pull focus away from the filter.
  const [shownFilter, setShownFilter] = useState(filter);
  if (filter !== shownFilter) {
    setShownFilter(filter);
    setMovedId(undefined);
    setNotice("");
  }

  useEffect(() => {
    let active = true;
    getCardStore()
      .listCards()
      .then((loaded) => {
        if (active) setCards(loaded);
      });
    return () => {
      active = false;
    };
  }, []);

  const close = () => setDialog(null);

  async function save(card: Card) {
    await getCardStore().saveCard(card);
    // The first card removes the call to action, which may have opened this.
    if (cards?.length === 0) addButton.current?.focus();
    setCards(await getCardStore().listCards());
    setNotice(
      dialog?.type === "create" && !statuses.includes(card.status)
        ? `${card.company} was added to ${card.status}, which this filter hides.`
        : "",
    );
    close();
  }

  async function remove(id: string) {
    await getCardStore().deleteCard(id);
    setCards(await getCardStore().listCards());
    close();
  }

  // The menu and drag and drop both end up here.
  async function moveCard(id: string, status: Status) {
    await getCardStore().moveCard(id, status);
    setMovedId(id);
    // The card is about to leave the view, so give focus a place to go.
    if (!statuses.includes(status)) filterSelect.current?.focus();
    setCards(await getCardStore().listCards());
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <button
          type="button"
          ref={addButton}
          onClick={() => setDialog({ type: "create" })}
          className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          Add card
        </button>
        <StatusFilterSelect ref={filterSelect} value={filter} />
        <ExportButton cards={cards ?? []} />
      </div>
      <p
        role="status"
        aria-label="Filter notice"
        className="text-sm text-zinc-600 not-empty:mb-4 dark:text-zinc-400"
      >
        {notice}
      </p>
      {cards?.length === 0 && (
        <div className="mb-4 rounded-lg border border-dashed border-zinc-300 p-4 text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
          <p className="mb-2">
            Track each job you are interested in, from saved to offer.
          </p>
          <button
            type="button"
            onClick={() => setDialog({ type: "create" })}
            className="font-medium text-zinc-900 underline dark:text-zinc-50"
          >
            Add your first card
          </button>
        </div>
      )}
      <Board
        cards={filterCards(cards ?? [], filter)}
        statuses={statuses}
        loading={!cards}
        onMove={moveCard}
        movedId={movedId}
        today={toIsoDate(new Date())}
        onEdit={(card) => setDialog({ type: "edit", card })}
        onDelete={(card) => setDialog({ type: "delete", card })}
      />
      {(dialog?.type === "create" || dialog?.type === "edit") && (
        <CardForm
          card={dialog.type === "edit" ? dialog.card : undefined}
          onSave={save}
          onCancel={close}
        />
      )}
      {dialog?.type === "delete" && (
        <DeleteConfirm
          card={dialog.card}
          onConfirm={() => remove(dialog.card.id)}
          onCancel={close}
        />
      )}
    </>
  );
}
