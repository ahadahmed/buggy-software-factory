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

// One entry of a card's status history: the status it entered, and when, as an
// ISO 8601 time from the server's clock.
export type HistoryEntry = { status: Status; at: string };

// A card as stored and shown, with its status history, oldest entry first.
// The server keeps the history: clients never send it. Cards saved before the
// history existed start with none.
export type CardWithHistory = Card & { history: HistoryEntry[] };

// A card that is not stored yet, such as a row of a CSV file.
export type NewCard = Omit<Card, "id">;

// What importing a CSV file would add. Nothing is written until it is applied.
export type CsvImportPlan = {
  // The file's text. The server checks it again when the plan is applied.
  text: string;
  // Names this import, so applying the same plan twice adds the cards once.
  importId: string;
  cards: NewCard[];
  // Rows with the same company and role as a card already on the board.
  duplicates: number;
};

// The fields an edit may change. Moving a card changes its status.
export type CardEdits = Partial<Omit<Card, "id" | "status">>;

// The cards on the board, and a token that changes with any stored change.
export type BoardData = {
  cards: CardWithHistory[];
  // Stored entries that are not valid cards. They are kept, but never listed.
  unreadable: number;
  token: string;
};

// Shape of card data at the current schema version, as kept in a backup file
// or in the localStorage of browsers that used the app before the database.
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
      // The file is larger than a restore takes (see MAX_BACKUP_BYTES).
      tooLarge: boolean;
    }
  | { text: string; readable: false };

// What a restore would do. Nothing is written until it is applied.
export type RestorePlan = {
  // The cards the restore stores, with the history the file holds.
  cards: CardWithHistory[];
  // What it replaces: counts of stored entries, or null when the stored data
  // cannot be read by this version of the app. Data from a newer version is
  // never replaced: planning a restore over it fails instead. `historyLost`
  // counts the cards on the board with history entries the file does not
  // have for them, such as any recorded history under an older backup.
  current: { cards: number; unreadable: number; historyLost: number } | null;
  // The backup text. It is checked again when the plan is applied.
  text: string;
  // The change token when the plan was made. Applying stops if it changed.
  snapshot: string;
};
