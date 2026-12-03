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

// Says how many imported cards the filter or search hides, or "" for none.
export function hiddenImportNotice(
  cards: readonly Pick<Card, "company" | "role" | "status">[],
  statuses: readonly Status[],
  term: string,
): string {
  const matches = new Set(searchCards(cards, term));
  let hidden = 0;
  const causes = new Set<"filter" | "search">();
  for (const card of cards) {
    const filtered = !statuses.includes(card.status);
    const unmatched = !matches.has(card);
    if (filtered) causes.add("filter");
    if (unmatched) causes.add("search");
    if (filtered || unmatched) hidden++;
  }
  if (hidden === 0) return "";
  const by = ["filter", "search"]
    .filter((cause) => causes.has(cause as "filter" | "search"))
    .join(" and ");
  if (cards.length === 1) return `The imported card is hidden by the ${by}.`;
  return `${hidden} of the ${cards.length} imported cards ${hidden === 1 ? "is" : "are"} hidden by the ${by}.`;
}
