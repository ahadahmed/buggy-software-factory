"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { restoreFocus } from "@/components/restore-focus";

// A modal overlay. Escape closes it, Tab stays inside it, and focus returns
// to where it was when it closes.
export function Dialog({
  title,
  role = "dialog",
  onClose,
  children,
}: {
  title: string;
  role?: "dialog" | "alertdialog";
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current
      ?.querySelector<HTMLElement>("input, textarea, button")
      ?.focus();
    return () => {
      if (previous) restoreFocus(previous);
    };
  }, []);

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") onClose();
    if (event.key !== "Tab") return;
    const items = ref.current!.querySelectorAll<HTMLElement>(
      "input, textarea, button",
    );
    const edge = items[event.shiftKey ? 0 : items.length - 1];
    // The panel itself can hold focus after a click on its text.
    const active = document.activeElement;
    if (active === edge || active === ref.current) {
      event.preventDefault();
      items[event.shiftKey ? items.length - 1 : 0].focus();
    }
  }

  return (
    <div
      // A press on the backdrop would move focus to the page behind.
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) event.preventDefault();
      }}
      className="fixed inset-0 z-10 flex items-center justify-center bg-black/50 p-4"
    >
      <div
        ref={ref}
        role={role}
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="max-h-full w-full max-w-md overflow-y-auto rounded-lg bg-white p-5 text-zinc-900 shadow-xl dark:bg-zinc-900 dark:text-zinc-50"
      >
        <h2 className="mb-4 text-lg font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  );
}
