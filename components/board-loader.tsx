"use client";

import { useEffect, useRef, useState } from "react";
import { Board } from "@/components/board";
import { CardForm } from "@/components/card-form";
import { DeleteConfirm } from "@/components/delete-confirm";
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
    setCards(await getCardStore().listCards());
  }

  return (
    <>
      <button
        type="button"
        ref={addButton}
        onClick={() => setDialog({ type: "create" })}
        className="mb-4 rounded-md bg-zinc-900 px-3 py-1.5 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900"
      >
        Add card
      </button>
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
        cards={cards ?? []}
        loading={!cards}
        onMove={moveCard}
        movedId={movedId}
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
