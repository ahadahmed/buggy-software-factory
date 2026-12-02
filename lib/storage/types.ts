// Column order on the board. Issue #4 renders columns in this order.
export const STATUSES = [
  "Saved",
  "Applied",
  "Interview",
  "Offer",
  "Rejected",
] as const;

export type Status = (typeof STATUSES)[number];

export type Card = {
  id: string;
  company: string;
  role: string;
  link: string;
  notes: string;
  status: Status;
  // "YYYY-MM-DD", absent when no follow-up is planned.
  followUpDate?: string;
};

// The fields an edit may change. Moving a card changes its status.
export type CardEdits = Partial<Omit<Card, "id" | "status">>;

// Shape of the data stored in localStorage at the current schema version.
export type StoredData = {
  version: number;
  // Entries are checked when read: some may not be a valid Card.
  cards: unknown[];
};
