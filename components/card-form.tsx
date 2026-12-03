"use client";

import { useState, type FormEvent } from "react";
import { CardHistory } from "@/components/card-history";
import { Dialog } from "@/components/dialog";
import { cardSchema, type CardFields } from "@/lib/card-schema";
import type { Card, CardEdits, CardWithHistory } from "@/lib/storage";

const FIELDS = [
  { name: "company", label: "Company" },
  { name: "role", label: "Role" },
  { name: "link", label: "Posting link" },
  { name: "notes", label: "Notes" },
  { name: "followUpDate", label: "Follow-up date" },
] as const;

// One form for both create (no card) and edit.
export function CardForm({
  card,
  current,
  error: saveError,
  saving,
  onSave,
  onInvalid,
  onCancel,
}: {
  card?: Card;
  // The card as the board last read it, for its status history. Shown when
  // editing.
  current?: CardWithHistory;
  // Why the last save failed.
  error?: string;
  // A save is running. Save stays focusable, and onSave ignores it.
  saving?: boolean;
  // For an edit, `edits` holds only the fields the user changed.
  onSave: (card: Card, edits?: CardEdits) => void;
  onInvalid?: () => void;
  onCancel: () => void;
}) {
  // What the form opened with, to tell which fields the user changed.
  const [initial] = useState<CardFields>(() => ({
    company: card?.company ?? "",
    role: card?.role ?? "",
    link: card?.link ?? "",
    notes: card?.notes ?? "",
    followUpDate: card?.followUpDate ?? "",
  }));
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<
    Partial<Record<keyof CardFields, string>>
  >({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = cardSchema.safeParse(values);
    // A half-typed or impossible date reads as "", which would silently drop
    // the date. Only the input itself knows.
    const date = event.currentTarget.querySelector<HTMLInputElement>(
      "#card-followUpDate",
    );
    const badDate = date?.validity.badInput;
    if (!result.success || badDate) {
      setErrors({
        ...Object.fromEntries(
          (result.error?.issues ?? []).map((issue) => [
            issue.path[0],
            issue.message,
          ]),
        ),
        ...(badDate && { followUpDate: "Enter a valid date" }),
      });
      onInvalid?.();
      return;
    }
    const fields = {
      ...result.data,
      followUpDate: result.data.followUpDate || undefined,
    };
    const next: Card = {
      id: card?.id ?? crypto.randomUUID(),
      status: card?.status ?? "Saved",
      ...fields,
    };
    if (!card) return onSave(next);
    onSave(
      next,
      Object.fromEntries(
        FIELDS.filter(({ name }) => values[name] !== initial[name]).map(
          ({ name }) => [name, fields[name]],
        ),
      ),
    );
  }

  return (
    <Dialog title={card ? "Edit card" : "Add card"} onClose={onCancel}>
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-3">
        {FIELDS.map(({ name, label }) => {
          const error = errors[name];
          const props = {
            id: `card-${name}`,
            value: values[name],
            "aria-invalid": error ? true : undefined,
            "aria-describedby": error ? `card-${name}-error` : undefined,
            onChange: (e: { target: { value: string } }) =>
              setValues({ ...values, [name]: e.target.value }),
            className:
              "rounded-md border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700",
          };
          return (
            <div key={name} className="flex flex-col gap-1">
              <label htmlFor={props.id} className="text-sm font-medium">
                {label}
              </label>
              {name === "notes" ? (
                <textarea rows={3} {...props} />
              ) : (
                <input
                  type={name === "followUpDate" ? "date" : "text"}
                  {...props}
                />
              )}
              {error && (
                <p
                  id={`card-${name}-error`}
                  className="text-sm text-red-600 dark:text-red-400"
                >
                  {error}
                </p>
              )}
            </div>
          );
        })}
        {card && current && (
          <CardHistory history={current.history} status={current.status} />
        )}
        {saveError && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {saveError}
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
            type="submit"
            // aria-disabled, not disabled, so that focus is not lost.
            aria-disabled={saving}
            className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm text-white aria-disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            Save
          </button>
        </div>
      </form>
    </Dialog>
  );
}
