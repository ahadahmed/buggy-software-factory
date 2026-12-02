import type { CardStore } from "./card-store";
import { LocalStorageCardStore } from "./local-storage-adapter";

export type { CardStore } from "./card-store";
export * from "./types";
export * from "./errors";

let store: CardStore | undefined;

// The one place components get card data from. Call it in the browser only
// (for example from a client component's effect), because the localStorage
// adapter needs `window`.
export function getCardStore(): CardStore {
  store ??= new LocalStorageCardStore();
  return store;
}
