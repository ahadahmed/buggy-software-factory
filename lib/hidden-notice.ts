import { searchCards } from "@/lib/search-cards";
import type { Card, Status } from "@/lib/storage";

// Says where a new card went when it is not on the board, or "" when it is.
export function hiddenNotice(
  card: Card,
  statuses: readonly Status[],
  term: string,
): string {
  const filtered = !statuses.includes(card.status);
  const unmatched = searchCards([card], term).length === 0;
  const added = `${card.company} was added to ${card.status}`;
  if (filtered) {
    const also = unmatched ? " The search hides it too." : "";
    return `${added}, which this filter hides.${also}`;
  }
  return unmatched ? `${added}, but the search hides it.` : "";
}
