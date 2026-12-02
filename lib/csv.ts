import type { Card } from "@/lib/storage";

function field(value: string): string {
  // A spreadsheet runs a value that starts like a formula, so mark it as text.
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(cards: Card[]): string {
  const rows = [
    ["Company", "Role", "Status", "Link", "Notes", "Follow-up date"],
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
