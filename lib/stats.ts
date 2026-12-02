import { STATUSES, type Card, type Status } from "@/lib/storage";

// By current status only: a card rejected without an application counts too.
const APPLIED: readonly Status[] = ["Applied", "Interview", "Offer", "Rejected"];

export type Stats = {
  counts: Record<Status, number>;
  total: number;
  applied: number;
  // Applied cards divided by all cards, or null without cards.
  rate: number | null;
};

export function cardStats(cards: Card[]): Stats {
  const counts = Object.fromEntries(
    STATUSES.map((status) => [status, 0]),
  ) as Record<Status, number>;
  for (const card of cards) counts[card.status]++;
  const total = cards.length;
  const applied = APPLIED.reduce((sum, status) => sum + counts[status], 0);
  return { counts, total, applied, rate: total ? applied / total : null };
}

// A whole percent, which reads 0% or 100% only when that is exact.
export function formatRate({ rate }: Stats): string {
  if (rate === null) return "Not available";
  const percent = Math.round(rate * 100);
  if (percent === 0 && rate > 0) return "<1%";
  if (percent === 100 && rate < 1) return "99%";
  return `${percent}%`;
}
