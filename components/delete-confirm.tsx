"use client";

import { Dialog } from "@/components/dialog";
import type { Card } from "@/lib/storage";

export function DeleteConfirm({
  card,
  error,
  onConfirm,
  onCancel,
}: {
  card: Card;
  // Why the last delete failed.
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog title="Delete card?" role="alertdialog" onClose={onCancel}>
      <p className="mb-4 text-sm">
        {card.company}, {card.role} will be removed. This cannot be undone.
      </p>
      {error && (
        <p role="alert" className="mb-4 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-3 py-1.5 text-sm"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-md bg-red-600 px-3 py-1.5 text-sm text-white"
        >
          Delete
        </button>
      </div>
    </Dialog>
  );
}
