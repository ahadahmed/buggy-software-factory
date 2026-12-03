"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { STATUSES, type Status } from "@/lib/storage";

// "Move to..." as a button list, so nothing moves until a target is chosen.
export function MoveMenu({
  label,
  current,
  focusOnMount,
  focusKey,
  moving,
  describedBy,
  onMove,
}: {
  label: string;
  current: Status;
  focusOnMount?: boolean;
  focusKey?: string;
  moving?: boolean;
  // The id of the text that says so.
  describedBy?: string;
  onMove: (status: Status) => void;
}) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  // A moved card is mounted again in its new column, and takes focus back then,
  // but never out of an open dialog.
  const [focusNow] = useState(focusOnMount);
  useLayoutEffect(() => {
    if (focusNow && !document.querySelector('[aria-modal="true"]')) {
      toggle.current?.focus();
    }
  }, [focusNow]);

  return (
    <div
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        setOpen(false);
        toggle.current?.focus();
      }}
    >
      <button
        type="button"
        ref={toggle}
        data-focus-key={focusKey}
        aria-label={label}
        aria-expanded={open}
        aria-describedby={describedBy}
        onClick={() => setOpen(!open)}
        className="underline"
      >
        Move to...
      </button>
      {open && (
        <div role="group" aria-label={label} className="flex flex-col">
          {STATUSES.filter((status) => status !== current).map((status) => (
            <button
              key={status}
              type="button"
              data-focus-key={focusKey}
              // aria-disabled, not disabled, so that focus is not lost.
              aria-disabled={moving}
              onClick={() => onMove(status)}
              className="py-1 text-left aria-disabled:opacity-50"
            >
              {status}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
