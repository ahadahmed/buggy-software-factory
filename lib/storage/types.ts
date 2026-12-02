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

// A backup to download. When the stored data cannot be read, `readable` is
// false and `text` is the stored text exactly as it is, so nothing is lost.
export type Backup =
  | {
      text: string;
      readable: true;
      // Entries in the file that restore refuses: not valid cards, or a
      // repeated id. Any of them makes the whole file unrestorable as it is.
      unrestorable: number;
    }
  | { text: string; readable: false };

// What a restore would do. Nothing is written until it is applied.
export type RestorePlan = {
  // The cards the restore stores.
  cards: Card[];
  // What it replaces: counts of stored entries, or null when the stored data
  // cannot be read by this version of the app.
  current: { cards: number; unreadable: number } | null;
  // True when `current` is null because a newer version of the app wrote the
  // stored data. Loading that version may still read it.
  newer: boolean;
  // The backup text. It is checked again when the plan is applied.
  text: string;
  // The stored text when the plan was made. Applying stops if it changed.
  snapshot: string | null;
};
