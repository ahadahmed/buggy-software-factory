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
};

// Shape of the data stored in localStorage at the current schema version.
export type StoredData = {
  version: number;
  cards: Card[];
};
