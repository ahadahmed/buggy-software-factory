"use client";

import { useId } from "react";
import type { HistoryEntry, Status } from "@/lib/storage";
import { MAX_HISTORY } from "@/lib/storage/stored-data";

// The user's own date and time format, for example "3 Dec 2026, 10:30".
const format = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

// A card's status history, oldest first. The list can take focus, so keyboard
// users can scroll it when it is longer than its box. A change from elsewhere
// can swap the list and the empty message: they share a focus key, so focus
// moves from one to the other rather than out of the dialog.
export function CardHistory({
  history,
  status,
}: {
  history: HistoryEntry[];
  // Where the card is now.
  status: Status;
}) {
  const heading = useId();
  const notes = [
    // Versions before the history move cards without recording it.
    history.length > 0 && history[history.length - 1].status !== status
      ? "Moves made by an earlier version of this app were not recorded, so this history may miss some."
      : "",
    history.length >= MAX_HISTORY
      ? `Only the latest ${MAX_HISTORY} status changes are kept.`
      : "",
  ].filter(Boolean);
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-1">
      <h3 id={heading} className="text-sm font-medium">
        Status history
      </h3>
      {history.length === 0 ? (
        <p
          tabIndex={-1}
          data-focus-key="card-history"
          className="text-sm text-zinc-600 dark:text-zinc-400"
        >
          No status changes recorded for this card yet.
        </p>
      ) : (
        <ol
          aria-labelledby={heading}
          tabIndex={0}
          data-focus-key="card-history"
          className="max-h-32 overflow-y-auto rounded-md border border-zinc-200 px-2 py-1 text-sm dark:border-zinc-700"
        >
          {history.map((entry, index) => (
            <li key={`${index}:${entry.at}`} className="flex justify-between gap-3 py-0.5">
              <span data-status>{entry.status}</span>
              <time
                dateTime={entry.at}
                className="text-zinc-600 dark:text-zinc-400"
              >
                {format.format(new Date(entry.at))}
              </time>
            </li>
          ))}
        </ol>
      )}
      {notes.map((note) => (
        <p key={note} className="text-xs text-zinc-600 dark:text-zinc-400">
          {note}
        </p>
      ))}
    </section>
  );
}
