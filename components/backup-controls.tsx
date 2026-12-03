"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Dialog } from "@/components/dialog";
import { saveFile } from "@/components/save-file";
import { toIsoDate } from "@/lib/overdue";
import {
  DataChangedError,
  getCardStore,
  InvalidBackupError,
  NewerDataError,
  type RestorePlan,
} from "@/lib/storage";

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

const NEWER =
  "The saved cards were written by a newer version of this app, and a restore would overwrite them. Nothing was changed. Reload the page.";

// A restore waiting for the user to confirm it. No file name means a reset to
// an empty board.
type Pending = { plan: RestorePlan; fileName?: string };

// What a pending restore replaces, in words.
function describePlan({ plan, fileName }: Pending): string[] {
  const { current } = plan;
  const backUp = " Download a backup first if you may need it.";
  if (fileName === undefined) {
    return [
      current
        ? `The ${count(current.cards + current.unreadable, "saved entry", "saved entries")} on the shared board will be deleted.`
        : `The saved data, which this app cannot read, will be deleted.${backUp}`,
      "This cannot be undone.",
    ];
  }
  let replaces = `They replace the saved data, which this app cannot read.${backUp}`;
  if (current) {
    replaces = `They replace the ${count(current.cards, "card", "cards")} on the shared board`;
    if (current.unreadable > 0) {
      replaces += ` and ${count(current.unreadable, "saved entry", "saved entries")} that could not be read`;
    }
    replaces += ".";
  }
  const lost = current?.historyLost ?? 0;
  return [
    `${fileName} has ${count(plan.cards.length, "card", "cards")}.`,
    replaces,
    ...(lost > 0
      ? [
          `Restoring loses the status history recorded for ${count(lost, "card", "cards")} on the board: ${fileName} does not have it.`,
        ]
      : []),
    "This cannot be undone.",
  ];
}

// Downloads everything stored as a file, and restores such a file after the
// user confirms what it replaces. The board is shared by every browser, so a
// restore replaces it for everyone. Restoring and starting an empty board are
// also the way back from stored data that cannot be read.
export function BackupControls({
  canReset,
  onRestored,
}: {
  // Offer an empty board, for stored data that cannot be read.
  canReset: boolean;
  // Called after a restore, to read the cards again.
  onRestored: () => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  // A ref, because a second click can come before the next render.
  const writing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  // A failure outside the dialog, and one inside it.
  const [error, setError] = useState("");
  const [dialogError, setDialogError] = useState("");
  const [notice, setNotice] = useState("");

  function start() {
    setError("");
    setNotice("");
    setDialogError("");
  }

  async function download() {
    start();
    try {
      const backup = await getCardStore().exportBackup();
      const day = toIsoDate(new Date());
      if (!backup.readable) {
        saveFile(backup.text, `job-cards-raw-${day}.txt`, "text/plain");
        return;
      }
      saveFile(backup.text, `job-cards-backup-${day}.json`, "application/json");
      const n = backup.unrestorable;
      const notes: string[] = [];
      if (n > 0) {
        notes.push(
          `This backup includes ${count(n, "saved entry", "saved entries")} that could not be read. Restore backup refuses the file until ${n === 1 ? "that entry is" : "they are"} fixed or removed.`,
        );
      }
      if (backup.tooLarge) {
        notes.push(
          "This backup is larger than Restore backup takes, so it cannot be restored as one file. Keep it as a copy of your cards.",
        );
      }
      setNotice(notes.join(" "));
    } catch {
      setError("Could not download a backup. Check your connection.");
    }
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Lets the same file be chosen again after it was refused.
    event.target.value = "";
    if (!file) return;
    start();
    let text: string;
    try {
      text = await file.text();
    } catch {
      setError(`Could not read ${file.name}. Nothing was changed.`);
      return;
    }
    try {
      setPending({
        plan: await getCardStore().planRestore(text),
        fileName: file.name,
      });
    } catch (failure) {
      setError(
        failure instanceof InvalidBackupError
          ? `Could not restore ${file.name}. ${failure.message} Nothing was changed.`
          : failure instanceof NewerDataError
            ? NEWER
            : "Could not restore the backup. Check your connection. Nothing was changed.",
      );
    }
  }

  async function startOver() {
    start();
    try {
      setPending({ plan: await getCardStore().planReset() });
    } catch (failure) {
      setError(
        failure instanceof NewerDataError
          ? NEWER
          : "Could not start an empty board. Check your connection. Nothing was changed.",
      );
    }
  }

  async function confirm() {
    if (!pending || writing.current) return;
    writing.current = true;
    setBusy(true);
    setDialogError("");
    try {
      try {
        await getCardStore().applyRestore(pending.plan);
      } catch (failure) {
        setDialogError(
          failure instanceof DataChangedError
            ? pending.fileName === undefined
              ? "The saved cards changed, perhaps in another browser. Nothing was changed. Cancel and try again."
              : "The saved cards changed after you chose the file, perhaps in another browser. Nothing was changed. Cancel and choose the file again."
            : failure instanceof NewerDataError
              ? NEWER
              : "Could not restore the backup. Check your connection. Nothing was changed.",
        );
        return;
      }
      await onRestored();
      setNotice(
        pending.fileName === undefined
          ? "Started an empty board."
          : `Restored ${count(pending.plan.cards.length, "card", "cards")} from ${pending.fileName}.`,
      );
      setPending(null);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  // A write cannot be called back, so the dialog stays until it answers.
  function cancel() {
    if (writing.current) return;
    setPending(null);
  }

  const button =
    "rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-900 dark:border-zinc-700 dark:text-zinc-50";

  return (
    <>
      <button type="button" onClick={download} className={button}>
        Download backup
      </button>
      <button
        type="button"
        onClick={() => input.current?.click()}
        className={button}
      >
        Restore backup
      </button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json,text/plain,.txt"
        aria-label="Backup file"
        className="hidden"
        onChange={choose}
      />
      {canReset && (
        <button type="button" onClick={startOver} className={button}>
          Start an empty board
        </button>
      )}
      <p
        role="status"
        aria-label="Backup notice"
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
        <Dialog
          title={
            pending.fileName === undefined
              ? "Start an empty board?"
              : "Restore backup?"
          }
          role="alertdialog"
          onClose={cancel}
        >
          {describePlan(pending).map((line) => (
            <p key={line} className="mb-2 text-sm">
              {line}
            </p>
          ))}
          {dialogError && (
            <p
              role="alert"
              className="mb-4 text-sm text-red-600 dark:text-red-400"
            >
              {dialogError}
            </p>
          )}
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
              // aria-disabled, not disabled, so that focus is not lost.
              aria-disabled={busy}
              onClick={confirm}
              className="rounded-md bg-red-600 px-3 py-1.5 text-sm text-white aria-disabled:opacity-50"
            >
              {pending.fileName === undefined ? "Start over" : "Restore"}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
