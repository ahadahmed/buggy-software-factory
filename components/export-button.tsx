"use client";

import { saveFile } from "@/components/save-file";
import { toCsv } from "@/lib/csv";
import type { Card } from "@/lib/storage";

// Downloads every card, whatever the board is filtered to.
export function ExportButton({ cards }: { cards: Card[] }) {
  function download() {
    // The byte order mark tells Excel the file is UTF-8.
    saveFile(
      "\uFEFF" + toCsv(cards),
      "job-cards.csv",
      "text/csv;charset=utf-8",
    );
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
