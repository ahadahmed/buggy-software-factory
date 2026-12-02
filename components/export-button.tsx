"use client";

import { toCsv } from "@/lib/csv";
import type { Card } from "@/lib/storage";

// Downloads every card, whatever the board is filtered to.
export function ExportButton({ cards }: { cards: Card[] }) {
  function download() {
    // The byte order mark tells Excel the file is UTF-8.
    const blob = new Blob(["﻿", toCsv(cards)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "job-cards.csv";
    link.click();
    // Revoked on the next task, so the browser has started the download.
    setTimeout(() => URL.revokeObjectURL(url));
  }

  return (
    <button
      type="button"
      onClick={download}
      disabled={cards.length === 0}
      className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-900 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-50"
    >
      Export CSV
    </button>
  );
}
