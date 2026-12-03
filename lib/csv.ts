import type { Card } from "@/lib/storage";

// The columns of an export, which an import (lib/csv-import.ts) reads back.
export const CSV_COLUMNS = [
  "Company",
  "Role",
  "Status",
  "Link",
  "Notes",
  "Follow-up date",
] as const;

// A value that starts like this would be run by a spreadsheet as a formula.
export const FORMULA_START = /^[=+\-@\t\r]/;

function field(value: string): string {
  // Mark such a value as text.
  const text = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(cards: Card[]): string {
  const rows = [
    [...CSV_COLUMNS],
    ...cards.map((c) => [
      c.company,
      c.role,
      c.status,
      c.link,
      c.notes,
      c.followUpDate ?? "",
    ]),
  ];
  return rows.map((row) => `${row.map(field).join(",")}\r\n`).join("");
}
