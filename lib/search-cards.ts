import type { Card } from "@/lib/storage";

// Reads the `q` URL parameter as the text to look for.
export function searchTerm(value: string | null | undefined): string {
  return value?.trim().toLowerCase() ?? "";
}

// Cards whose company or role contains the text, ignoring case and outer
// spaces. Empty text matches all.
export function searchCards(cards: Card[], text: string): Card[] {
  const term = searchTerm(text);
  return cards.filter(
    (card) =>
      card.company.toLowerCase().includes(term) ||
      card.role.toLowerCase().includes(term),
  );
}
