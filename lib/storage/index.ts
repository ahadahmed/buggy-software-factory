import type { CardStore } from "./card-store";
import { httpTransport } from "./http-transport";
import { RemoteCardStore } from "./remote-card-store";

export type { CardStore } from "./card-store";
export * from "./types";
export * from "./errors";
export {
  hideBrowserCards,
  markBrowserCardsImported,
  readBrowserCards,
  type BrowserCards,
} from "./browser-cards";

let store: CardStore | undefined;

// The one place components get card data from. Call it in the browser only
// (for example from a client component's effect or event handler).
export function getCardStore(): CardStore {
  store ??= new RemoteCardStore(httpTransport);
  return store;
}

// For tests: use another store, such as one on a test database. Undefined
// goes back to the real one.
export function setCardStore(next: CardStore | undefined): void {
  store = next;
}
