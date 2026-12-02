import type { Card } from "@/lib/storage";

// Dates are "YYYY-MM-DD", so they compare as text. `today` is passed in so the
// result does not depend on the clock.
export function isOverdue(
  card: Pick<Card, "status" | "followUpDate">,
  today: string,
): boolean {
  if (card.status === "Offer" || card.status === "Rejected") return false;
  return !!card.followUpDate && card.followUpDate < today;
}

// The calendar day where the user is, not the UTC one.
export function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
