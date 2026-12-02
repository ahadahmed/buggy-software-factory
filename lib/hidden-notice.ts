import { searchCards } from "@/lib/search-cards";
import type { Card, Status } from "@/lib/storage";

// Says why a card just added or edited is not on the board, or "" when it is.
export function hiddenNotice(
  card: Card,
  statuses: readonly Status[],
  term: string,
  edited = false,
): string {
  const filtered = !statuses.includes(card.status);
  const unmatched = searchCards([card], term).length === 0;
  if (!filtered && !unmatched) return "";
  const done = edited
    ? `Changes to ${card.company} were saved`
    : `${card.company} was added to ${card.status}`;
  if (!filtered) return `${done}, but the search hides it.`;
  const where = edited
    ? `${done}. It is in ${card.status}, which this filter hides.`
    : `${done}, which this filter hides.`;
  return unmatched ? `${where} The search hides it too.` : where;
}
