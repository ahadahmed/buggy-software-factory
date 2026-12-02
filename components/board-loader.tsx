"use client";

import { useEffect, useState } from "react";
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
  const [cards, setCards] = useState<Card[]>([]);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [movedId, setMovedId] = useState<string>();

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
        onClick={() => setDialog({ type: "create" })}
        className="mb-4 rounded-md bg-zinc-900 px-3 py-1.5 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900"
      >
        Add card
      </button>
      <Board
        cards={cards}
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
