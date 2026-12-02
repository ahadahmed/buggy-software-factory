import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore, type Card } from "@/lib/storage";
import { STORAGE_KEY } from "@/lib/storage/local-storage-adapter";

let query = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query),
}));

afterEach(() => {
  query = "";
  window.localStorage.clear();
});

const card = (company: string): Card => ({
  id: company,
  company,
  role: "Dev",
  link: "",
  notes: "",
  status: "Saved",
});

async function renderWith(...companies: string[]) {
  for (const company of companies) {
    await getCardStore().saveCard(card(company));
  }
  render(<BoardLoader />);
  await screen.findByRole("button", {
    name: companies.length ? `Edit ${companies[0]}, Dev` : "Add your first card",
  });
}

// jsdom never fires this for its own window, as a browser would not either.
async function notify(key: string | null = STORAGE_KEY) {
  await act(async () => {
    window.dispatchEvent(
      new StorageEvent("storage", {
        key,
        storageArea: window.localStorage,
      }),
    );
  });
}

// A change made by another tab, followed by the event this tab receives.
async function elsewhere(change: () => unknown) {
  await change();
  await notify();
}

const store = (data: string) => () =>
  window.localStorage.setItem(STORAGE_KEY, data);

// fireEvent.click does not focus, so focus first, as a keyboard user would.
function press(element: HTMLElement) {
  element.focus();
  fireEvent.click(element);
}

const button = (name: string) => screen.getByRole("button", { name });
const column = (name: string) => screen.getByRole("region", { name });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const closed = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
const warning = () => screen.getByRole("status", { name: "Storage warning" });

describe("saving an out-of-date edit", () => {
  it.each(["with", "without"])(
    "keeps a move made elsewhere, %s the storage event",
    async (how) => {
      await renderWith("Acme");
      press(button("Edit Acme, Dev"));
      await getCardStore().moveCard("Acme", "Offer");
      if (how === "with") await notify();
      type("Role", "Lead");
      press(button("Save"));
      await closed();

      expect(within(column("Offer")).getByText("Lead")).toBeInTheDocument();
      expect(((await getCardStore().listCards()).find((c) => c.id === "Acme"))?.status).toBe("Offer");
      expect(button("Edit Acme, Lead")).toHaveFocus();
    },
  );

  it("keeps fields that were edited elsewhere and not here", async () => {
    await renderWith("Acme");
    press(button("Edit Acme, Dev"));
    await getCardStore().saveCard({ ...card("Acme"), notes: "from the other" });
    type("Role", "Lead");
    press(button("Save"));
    await closed();
    expect((await getCardStore().listCards()).find((c) => c.id === "Acme")).toMatchObject({
      role: "Lead",
      notes: "from the other",
    });
  });

  it.each(["with", "without"])(
    "does not recreate a card deleted elsewhere, %s the storage event",
    async (how) => {
      await renderWith("Acme", "Globex");
      press(button("Edit Acme, Dev"));
      await getCardStore().deleteCard("Acme");
      if (how === "with") await notify();
      type("Role", "Lead");
      press(button("Save"));

      const dialog = screen.getByRole("dialog");
      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "Nothing was saved",
      );
      expect(screen.getByLabelText("Role")).toHaveValue("Lead");
      expect(await getCardStore().listCards()).toEqual([card("Globex")]);

      if (how === "with") {
        press(button("Cancel"));
        expect(button("Add card")).toHaveFocus();
      }
    },
  );
});

describe("a change in another tab", () => {
  it("shows a move and a delete", async () => {
    await renderWith("Acme", "Globex");
    await elsewhere(() => getCardStore().moveCard("Acme", "Offer"));
    expect(within(column("Offer")).getByText("Acme")).toBeInTheDocument();
    await elsewhere(() => getCardStore().deleteCard("Globex"));
    expect(screen.queryByText("Globex")).toBeNull();
  });

  it("updates the unreadable count", async () => {
    await renderWith("Acme");
    await elsewhere(store(JSON.stringify([card("Acme"), { id: "bad" }])));
    expect(warning()).toHaveTextContent("could not be read: 1");
    await elsewhere(store(JSON.stringify([card("Acme")])));
    expect(warning()).toBeEmptyDOMElement();
  });

  it.each([
    ["newer", '{"version":99,"cards":[]}', "newer version"],
    ["unreadable", "{not json", "Nothing was changed"],
  ])("shows %s data, then recovers", async (_, data, message) => {
    await renderWith("Acme");
    button("Edit Acme, Dev").focus();
    await elsewhere(store(data));
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("alert")).toHaveFocus();
    expect(screen.queryByRole("region", { name: "Saved" })).toBeNull();
    expect(button("Add card")).toBeDisabled();

    await elsewhere(store(JSON.stringify([card("Acme")])));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(button("Add card")).toBeEnabled();
    expect(button("Add card")).toHaveFocus();
    expect(within(column("Saved")).getByText("Acme")).toBeInTheDocument();
  });

  it("leaves focus on the filter when the data turns unreadable", async () => {
    await renderWith("Acme");
    screen.getByLabelText("Show").focus();
    await elsewhere(store("{not json"));
    expect(screen.getByLabelText("Show")).toHaveFocus();
  });

  it("empties the board when the data is cleared", async () => {
    await renderWith("Acme");
    button("Export CSV").focus();
    window.localStorage.clear();
    await notify(null);
    expect(screen.queryByText("Acme")).toBeNull();
    expect(button("Add your first card")).toBeInTheDocument();
    expect(button("Add card")).toHaveFocus();
  });

  it.each(["Edit", "Delete", "Move"])(
    "keeps focus on the %s control of a card moved elsewhere",
    async (kind) => {
      await renderWith("Acme");
      const name = kind === "Move" ? "Move Acme, Dev to" : `${kind} Acme, Dev`;
      button(name).focus();
      await elsewhere(() => getCardStore().moveCard("Acme", "Offer"));
      expect(column("Offer")).toContainElement(button(name));
      expect(button(name)).toHaveFocus();
    },
  );

  it.each([
    ["deleted", () => getCardStore().deleteCard("Acme")],
    ["hidden by the filter", () => getCardStore().moveCard("Acme", "Offer")],
  ])("moves focus to Add card when the card is %s", async (_, change) => {
    query = "status=saved";
    await renderWith("Acme", "Globex");
    button("Edit Acme, Dev").focus();
    await elsewhere(change);
    expect(button("Add card")).toHaveFocus();
  });

  it("moves focus to Add card when the first-card button goes", async () => {
    await renderWith();
    button("Add your first card").focus();
    await elsewhere(() => getCardStore().saveCard(card("Acme")));
    expect(button("Add card")).toHaveFocus();
  });

  it("does not pull focus to a card moved here earlier", async () => {
    await renderWith("Acme");
    press(button("Move Acme, Dev to"));
    press(button("Offer"));
    await within(column("Offer")).findByText("Acme");
    (document.activeElement as HTMLElement).blur();
    await elsewhere(() => getCardStore().moveCard("Acme", "Applied"));
    expect(document.body).toHaveFocus();
  });

  it("leaves an open form alone, and Cancel returns to the card", async () => {
    await renderWith("Acme");
    press(button("Edit Acme, Dev"));
    type("Role", "Lead");
    screen.getByLabelText("Role").focus();
    await elsewhere(() => getCardStore().moveCard("Acme", "Offer"));
    expect(screen.getByLabelText("Role")).toHaveFocus();
    expect(screen.getByLabelText("Role")).toHaveValue("Lead");
    press(button("Cancel"));
    expect(column("Offer")).toContainElement(button("Edit Acme, Dev"));
    expect(button("Edit Acme, Dev")).toHaveFocus();
  });

  it("keeps the open form when the data turns unreadable", async () => {
    await renderWith("Acme");
    press(button("Edit Acme, Dev"));
    await elsewhere(store("{not json"));
    expect(screen.getByLabelText("Company")).toHaveFocus();
    press(button("Save"));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByText(/Nothing was changed/)).toBeVisible();
    press(button("Cancel"));
    expect(screen.getByRole("alert")).toHaveFocus();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe("{not json");
  });

  it("names the card as it is now in the delete confirmation", async () => {
    await renderWith("Acme");
    press(button("Delete Acme, Dev"));
    await elsewhere(() =>
      getCardStore().saveCard({ ...card("Acme"), role: "Lead" }),
    );
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Acme, Lead");
  });
});

describe("repeated failed refreshes", () => {
  it("do not move focus on a later, unrelated render", async () => {
    await renderWith("Acme");
    press(button("Edit Acme, Dev"));
    screen.getByLabelText("Company").focus();
    await elsewhere(store("{broken"));
    await elsewhere(store("{still broken"));
    press(button("Save"));
    await screen.findByText(/Nothing was changed/, { selector: "form p" });
    expect(button("Save")).toHaveFocus();
  });
});
