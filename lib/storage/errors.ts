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
