"use client";

import { useEffect, useState } from "react";
import { Board } from "@/components/board";
import { CardForm } from "@/components/card-form";
import { DeleteConfirm } from "@/components/delete-confirm";
import { getCardStore, type Card } from "@/lib/storage";

type OpenDialog =
  | { type: "create" }
  | { type: "edit"; card: Card }
  | { type: "delete"; card: Card };

// Browser-only: reads cards from storage after mount, renders the board, and
// runs the add, edit and delete dialogs.
export function BoardLoader() {
  const [cards, setCards] = useState<Card[]>([]);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);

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
