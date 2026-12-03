// The stored data was written by a newer version of the app than this one.
export class NewerDataError extends Error {
  name = "NewerDataError";
}

// The stored data is not in any shape this app can read.
export class UnreadableDataError extends Error {
  name = "UnreadableDataError";
}

// The card to change is not stored, for example because another tab deleted it.
export class CardNotFoundError extends Error {
  name = "CardNotFoundError";
}

// The card changed elsewhere (for example in another browser) after the view
// that asked for the change was shown. Nothing was changed.
export class CardChangedError extends Error {
  name = "CardChangedError";
}

// A backup file that cannot be restored. The message says why, for the user.
export class InvalidBackupError extends Error {
  name = "InvalidBackupError";
}

// The stored data changed between planning a restore and applying it, for
// example in another browser, or an import found cards already stored.
export class DataChangedError extends Error {
  name = "DataChangedError";
}

// A CSV file that cannot be imported. The message says why, for the user.
export class InvalidCsvError extends Error {
  name = "InvalidCsvError";
}
