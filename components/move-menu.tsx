"use client";

import { useRef, useState } from "react";
import { STATUSES, type Status } from "@/lib/storage";

// "Move to..." as a button list, so nothing moves until a target is chosen.
export function MoveMenu({
  label,
  current,
  focusOnMount,
  onMove,
}: {
  label: string;
  current: Status;
  focusOnMount?: boolean;
  onMove: (status: Status) => void;
}) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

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
        // A moved card is mounted again in its new column.
        autoFocus={focusOnMount}
        aria-label={label}
        aria-expanded={open}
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
              onClick={() => onMove(status)}
              className="py-1 text-left"
            >
              {status}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
