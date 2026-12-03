"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Dialog } from "@/components/dialog";
import { MAX_CSV_BYTES } from "@/lib/card-schema";
import { CSV_TOO_LARGE, csvSizeProblem } from "@/lib/csv-import";
import {
  DataChangedError,
  getCardStore,
  InvalidCsvError,
  NewerDataError,
  UnreadableDataError,
  type CsvImportPlan,
  type NewCard,
} from "@/lib/storage";

const count = (n: number) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? "card" : "cards"}`;

// A chosen file. Without a plan it is still being checked; with one, the
// import waits for the user to confirm it.
type Pending = { fileName: string; plan?: CsvImportPlan };

function duplicateWarning(n: number): string {
  return n === 1
    ? "1 of them has the same company and role as a card already on the board. It will be added as another card."
    : `${n.toLocaleString("en-US")} of them have the same company and role as a card already on the board. They will be added as extra cards.`;
}

const NEWER =
  "The saved cards were written by a newer version of this app. Nothing was changed. Reload the page.";
const UNREADABLE =
  "The saved cards could not be read. Nothing was changed. Use Download backup to keep them as they are, then Restore backup or Start an empty board, and import the file again.";

// The stored data is in a state no import can write to.
const unusable = (failure: unknown) =>
  failure instanceof NewerDataError || failure instanceof UnreadableDataError;

const CHANGED =
  "The cards on the board that match this file changed after it was checked. Nothing was added.";

// Adds the cards of a CSV file, such as an export, to the board after the user
// confirms. It only adds: the cards already there are never changed.
export function CsvImport({
  disabled,
  onImported,
  onUnusable,
}: {
  disabled?: boolean;
  // Called with the added cards, to read the board again.
  onImported: (cards: NewCard[]) => Promise<void>;
  // Called when the stored data cannot be written, to read the board again,
  // which then shows the ways out.
  onUnusable: () => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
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
      if (turn !== latest.current) return;
      setPending(null);
      setError(reason);
    };
    const invalid = (reason: string) =>
      refuse(`Could not import ${file.name}. ${reason} Nothing was changed.`);

    // Before reading it, so a huge file is not loaded. A file is never smaller
    // than its text, but for a byte order mark.
    if (file.size > MAX_CSV_BYTES + 3) return invalid(CSV_TOO_LARGE);
    // The dialog opens now, so nothing else can be started while the file is
    // checked. It gives focus back to what had it.
    trigger.current?.focus();
    setPending({ fileName: file.name });
    let bytes: ArrayBuffer;
    try {
      bytes = await file.arrayBuffer();
    } catch {
      return refuse(`Could not read ${file.name}. Nothing was changed.`);
    }
    // Abandoned while it was read.
    if (turn !== latest.current) return;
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
      setPending({ plan, fileName: file.name });
    } catch (failure) {
      // Abandoned: say nothing about it.
      if (turn !== latest.current) return;
      if (failure instanceof InvalidCsvError) return invalid(failure.message);
      if (failure instanceof NewerDataError) refuse(NEWER);
      else if (failure instanceof UnreadableDataError) refuse(UNREADABLE);
      else {
        refuse(
          `Could not check ${file.name}. Check your connection. Nothing was changed.`,
        );
      }
      // Not awaited: a slow read must not keep the dialog from closing.
      if (unusable(failure)) void onUnusable();
    }
  }

  // The matches changed: plan again, so the user confirms what is true now.
  async function askAgain({ importId, text }: CsvImportPlan, fileName: string) {
    const next = await getCardStore().planCsvImport(text);
    setPending({ fileName, plan: { ...next, importId } });
    setDialogError(
      `${CHANGED}${next.duplicates === 0 ? " None of them match a card now." : ""} Confirm again to add the cards, or cancel.`,
    );
    // As when first asked, so that a second Enter does not add them.
    cancelButton.current?.focus();
  }

  async function confirm() {
    const plan = pending?.plan;
    if (!pending || !plan || writing.current) return;
    writing.current = true;
    setBusy(true);
    setDialogError("");
    const { fileName } = pending;
    try {
      try {
        await getCardStore().importCsv(plan);
      } catch (failure) {
        if (!(failure instanceof DataChangedError)) throw failure;
        await askAgain(plan, fileName);
        return;
      }
      await onImported(plan.cards);
      setNotice(`Added ${count(plan.cards.length)} from ${fileName}.`);
      setPending(null);
    } catch (failure) {
      setDialogError(
        failure instanceof InvalidCsvError
          ? `${failure.message} Nothing was added.`
          : failure instanceof NewerDataError
            ? NEWER
            : failure instanceof UnreadableDataError
              ? `Cancel this import. ${UNREADABLE}`
              : "Could not confirm the import. Check your connection and try again. The cards are added all together or not at all, and trying again here does not add them twice.",
      );
      // Not awaited: a slow read must not keep the dialog from closing.
      if (unusable(failure)) void onUnusable();
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  // A check is abandoned. A write cannot be called back, so the dialog stays
  // until it answers.
  function cancel() {
    if (writing.current) return;
    latest.current++;
    setPending(null);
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
          {/* Announced when the result of the check replaces "Checking". */}
          <div aria-live="polite">
            {pending.plan ? (
              <>
                <p className="mb-2 text-sm break-words">
                  {pending.fileName} has {count(pending.plan.cards.length)}.{" "}
                  {pending.plan.cards.length === 1 ? "It" : "They"} will be
                  added to the shared board. The cards already there are not
                  changed.
                </p>
                {pending.plan.duplicates > 0 && (
                  <p className="mb-2 text-sm">
                    {duplicateWarning(pending.plan.duplicates)}
                  </p>
                )}
              </>
            ) : (
              <p className="mb-2 text-sm break-words">
                Checking {pending.fileName}…
              </p>
            )}
          </div>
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
              ref={cancelButton}
              type="button"
              aria-disabled={busy}
              onClick={cancel}
              className="rounded-md px-3 py-1.5 text-sm aria-disabled:opacity-50"
            >
              Cancel
            </button>
            {pending.plan && (
              <button
                type="button"
                aria-disabled={busy}
                onClick={confirm}
                className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm text-white aria-disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
              >
                {busy ? "Adding…" : `Add ${count(pending.plan.cards.length)}`}
              </button>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
