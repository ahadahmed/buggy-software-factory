import { MAX_BACKUP_BYTES } from "@/lib/card-schema";
import { InvalidBackupError, NewerDataError } from "./errors";
import { CURRENT_VERSION, cardProblem, migrate } from "./stored-data";
import type { CardWithHistory } from "./types";

// Marks a file as a backup from this app.
export const BACKUP_APP = "job-tracker";

// The text of a backup file holding these stored entries. Entries that are not
// valid cards are kept, so nothing is lost; such a file cannot be restored
// until they are fixed.
export function serializeBackup(entries: unknown[]): string {
  return `${JSON.stringify(
    { app: BACKUP_APP, version: CURRENT_VERSION, cards: entries },
    null,
    2,
  )}\n`;
}

// Why a backup file is too large to restore, or null. It counts what a server
// action sends: the text as a JSON string, in UTF-8.
export function backupSizeProblem(text: string): string | null {
  const bytes = new TextEncoder().encode(JSON.stringify(text)).length;
  return bytes > MAX_BACKUP_BYTES
    ? `The file is too large to restore at once (the limit is about ${(MAX_BACKUP_BYTES / 1000).toLocaleString("en-US")} KB).`
    : null;
}

// Reads a backup file, upgrading older versions (their cards get an empty
// status history). The whole file must be valid: any problem throws
// InvalidBackupError with a message for the user, and no part of the file is
// used.
export function parseBackup(text: string): {
  version: number;
  cards: CardWithHistory[];
} {
  const tooLarge = backupSizeProblem(text);
  if (tooLarge) throw new InvalidBackupError(tooLarge);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new InvalidBackupError(
      "The file is not valid JSON. It may be cut off, or not a backup from this app.",
    );
  }

  if (
    raw !== null &&
    typeof raw === "object" &&
    "app" in raw &&
    raw.app !== BACKUP_APP
  ) {
    throw new InvalidBackupError("The file is a backup from a different app.");
  }

  let data;
  try {
    data = migrate(raw);
  } catch (error) {
    if (!(error instanceof NewerDataError)) throw error;
    const version = (raw as { version: number }).version;
    throw new InvalidBackupError(
      `The file is from a newer version of this app (version ${version}). This version reads up to version ${CURRENT_VERSION}.`,
    );
  }
  if (!data) {
    throw new InvalidBackupError(
      "The file has no list of cards, or its version is not valid.",
    );
  }

  const seen = new Map<string, number>();
  data.cards.forEach((entry, index) => {
    const problem = cardProblem(entry);
    if (problem) {
      throw new InvalidBackupError(
        `Card ${index + 1} in the file is not valid: ${problem}.`,
      );
    }
    const { id } = entry as CardWithHistory;
    const first = seen.get(id);
    if (first !== undefined) {
      throw new InvalidBackupError(
        `Cards ${first + 1} and ${index + 1} in the file share the id ${JSON.stringify(id)}.`,
      );
    }
    seen.set(id, index);
  });

  return { version: data.version, cards: data.cards as CardWithHistory[] };
}
