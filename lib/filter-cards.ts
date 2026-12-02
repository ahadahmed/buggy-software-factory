import { STATUSES, type Card, type Status } from "@/lib/storage";

// "active" hides Rejected.
export type StatusFilter = "all" | "active" | Status;

// Reads the `status` URL parameter. Anything unknown shows everything.
export function parseFilter(value: string | null | undefined): StatusFilter {
  const text = value?.toLowerCase();
  if (text === "active") return "active";
  return STATUSES.find((status) => status.toLowerCase() === text) ?? "all";
}

export function visibleStatuses(filter: StatusFilter): Status[] {
  if (filter === "all") return [...STATUSES];
  if (filter === "active") return STATUSES.filter((s) => s !== "Rejected");
  return [filter];
}

export function filterCards(cards: Card[], filter: StatusFilter): Card[] {
  const visible = visibleStatuses(filter);
  return cards.filter((card) => visible.includes(card.status));
}
