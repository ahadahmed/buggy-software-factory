"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Dialog } from "@/components/dialog";
import { MAX_CSV_BYTES } from "@/lib/card-schema";
import { CSV_TOO_LARGE, csvSizeProblem } from "@/lib/csv-import";
import {
  getCardStore,
  InvalidCsvError,
  NewerDataError,
  UnreadableDataError,
  type CsvImportPlan,
  type NewCard,
} from "@/lib/storage";

const count = (n: number) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? "card" : "cards"}`;

// An import waiting for the user to confirm it.
type Pending = { plan: CsvImportPlan; fileName: string };

function duplicateWarning(n: number): string {
  return n === 1
    ? "1 of them has the same company and role as a card already on the board. It will be added as another card."
    : `${n.toLocaleString("en-US")} of them have the same company and role as a card already on the board. They will be added as extra cards.`;
}

// Why the server refused or failed, or `fallback` when it was not reached.
function describe(failure: unknown, fallback: string): string {
  if (failure instanceof NewerDataError) {
    return "The saved cards were written by a newer version of this app. Nothing was changed. Reload the page.";
  }
  if (failure instanceof UnreadableDataError) {
    return "The saved cards could not be read. Nothing was changed.";
  }
  return fallback;
}

// Adds the cards of a CSV file, such as an export, to the board after the user
// confirms. It only adds: the cards already there are never changed.
export function CsvImport({
  disabled,
  onImported,
}: {
  disabled?: boolean;
  // Called with the added cards, to read the board again.
  onImported: (cards: NewCard[]) => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  // Only the latest chosen file is used.
  const latest = useRef(0);
  // A ref, because a second click can come before the next render.
  const writing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  // A failure outside the dialog, and one inside it.
  const [error, setError] = useState("");
  const [dialogError, setDialogError] = useState("");
  const [notice, setNotice] = useState("");

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Lets the same file be chosen again after it was refused.
    event.target.value = "";
    if (!file) return;
    const turn = ++latest.current;
    setError("");
    setNotice("");
    setDialogError("");
    const refuse = (reason: string) => {
      if (turn === latest.current) setError(reason);
    };
    const invalid = (reason: string) =>
      refuse(`Could not import ${file.name}. ${reason} Nothing was changed.`);

    // Before reading it, so a huge file is not loaded. A file is never smaller
    // than its text, but for a byte order mark.
    if (file.size > MAX_CSV_BYTES + 3) return invalid(CSV_TOO_LARGE);
    let bytes: ArrayBuffer;
    try {
      bytes = await file.arrayBuffer();
    } catch {
      return refuse(`Could not read ${file.name}. Nothing was changed.`);
    }
    let text: string;
    try {
      // Fails on other encodings, rather than storing wrong characters.
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return invalid(
        "The file is not UTF-8 text. Save it as CSV UTF-8, then try again.",
      );
    }
    const tooLarge = csvSizeProblem(text);
    if (tooLarge) return invalid(tooLarge);

    try {
      const plan = await getCardStore().planCsvImport(text);
      if (turn !== latest.current) return;
      // The dialog gives focus back to what had it.
      trigger.current?.focus();
      setPending({ plan, fileName: file.name });
    } catch (failure) {
      if (failure instanceof InvalidCsvError) return invalid(failure.message);
      refuse(
        describe(
          failure,
          `Could not check ${file.name}. Check your connection. Nothing was changed.`,
        ),
      );
    }
  }

  async function confirm() {
    if (!pending || writing.current) return;
    writing.current = true;
    setBusy(true);
    setDialogError("");
    const { plan, fileName } = pending;
    try {
      await getCardStore().importCsv(plan);
      await onImported(plan.cards);
      setNotice(`Added ${count(plan.cards.length)} from ${fileName}.`);
      setPending(null);
    } catch (failure) {
      setDialogError(
        failure instanceof InvalidCsvError
          ? `${failure.message} Nothing was added.`
          : describe(
              failure,
              "Could not confirm the import. Check your connection and try again. The cards are added all together or not at all, and trying again here does not add them twice.",
            ),
      );
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  // The write cannot be called back, so the dialog stays until it answers.
  function cancel() {
    if (!writing.current) setPending(null);
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
        className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-900 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-50"
      >
        Import CSV
      </button>
      <input
        ref={input}
        type="file"
        accept="text/csv,.csv"
        aria-label="CSV file"
        className="hidden"
        onChange={choose}
      />
      <p
        role="status"
        aria-label="CSV import notice"
        className="basis-full text-sm text-zinc-600 empty:hidden dark:text-zinc-400"
      >
        {notice}
      </p>
      {error && (
        <p
          role="alert"
          className="basis-full text-sm text-red-600 dark:text-red-400"
        >
          {error}
        </p>
      )}
      {pending && (
        <Dialog title="Import CSV?" role="alertdialog" onClose={cancel}>
          <p className="mb-2 text-sm break-words">
            {pending.fileName} has {count(pending.plan.cards.length)}.{" "}
            {pending.plan.cards.length === 1 ? "It" : "They"} will be added to
            the shared board. The cards already there are not changed.
          </p>
          {pending.plan.duplicates > 0 && (
            <p className="mb-2 text-sm">
              {duplicateWarning(pending.plan.duplicates)}
            </p>
          )}
          {dialogError && (
            <p
              role="alert"
              className="mb-4 text-sm text-red-600 dark:text-red-400"
            >
              {dialogError}
            </p>
          )}
          {/* aria-disabled, not disabled, so that focus is not lost. */}
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              aria-disabled={busy}
              onClick={cancel}
              className="rounded-md px-3 py-1.5 text-sm aria-disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              aria-disabled={busy}
              onClick={confirm}
              className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm text-white aria-disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
            >
              {busy ? "Adding…" : `Add ${count(pending.plan.cards.length)}`}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
