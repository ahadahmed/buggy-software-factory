import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore, type Card, type Status } from "@/lib/storage";
import { STORAGE_KEY } from "@/lib/storage/local-storage-adapter";

let query = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query),
}));

afterEach(() => {
  query = "";
  window.localStorage.clear();
  vi.restoreAllMocks();
});

const card = (id: string, status: Status = "Saved"): Card => ({
  id,
  company: id,
  role: "Dev",
  link: "",
  notes: "",
  status,
});

const header = () => screen.queryByRole("group", { name: "Card statistics" });

// "label value" for each entry, as it is read out.
const entries = () =>
  Array.from(
    header()?.querySelectorAll("dt") ?? [],
    (term) => `${term.textContent} ${term.nextElementSibling?.textContent}`,
  );

const stats = (
  [saved, applied, interview, offer, rejected]: number[],
  total: number,
  rate: string,
) => [
  `Saved ${saved}`,
  `Applied ${applied}`,
  `Interview ${interview}`,
  `Offer ${offer}`,
  `Rejected ${rejected}`,
  `Total ${total}`,
  `Application rate ${rate}`,
];

const shows = (expected: string[]) =>
  waitFor(() => expect(entries()).toEqual(expected));

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const changeElsewhere = (data: string) =>
  act(async () => {
    window.localStorage.setItem(STORAGE_KEY, data);
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: STORAGE_KEY,
        storageArea: window.localStorage,
      }),
    );
  });

const seed = async (...cards: Card[]) => {
  for (const each of cards) await getCardStore().saveCard(each);
};

describe("stats header", () => {
  it("shows the stored cards", async () => {
    await seed(card("a"), card("b", "Applied"), card("c", "Rejected"));
    render(<BoardLoader />);
    await shows(stats([1, 1, 0, 0, 1], 3, "67% (2 of 3)"));
  });

  it("shows no rate, and no NaN, for an empty board", async () => {
    render(<BoardLoader />);
    await shows(stats([0, 0, 0, 0, 0], 0, "Not available"));
    expect(document.body).not.toHaveTextContent("NaN");
  });

  it("follows add, move and delete", async () => {
    render(<BoardLoader />);
    await screen.findByRole("button", { name: "Add your first card" });
    click("Add card");
    type("Company", "Acme");
    type("Role", "Dev");
    click("Save");
    await shows(stats([1, 0, 0, 0, 0], 1, "0% (0 of 1)"));

    click("Move Acme, Dev to");
    click("Offer");
    await shows(stats([0, 0, 0, 1, 0], 1, "100% (1 of 1)"));

    click("Delete Acme, Dev");
    click("Delete");
    await shows(stats([0, 0, 0, 0, 0], 0, "Not available"));
  });

  it("follows a restore", async () => {
    render(<BoardLoader />);
    await screen.findByRole("button", { name: "Add your first card" });
    const backup = JSON.stringify({
      app: "job-tracker",
      version: 2,
      cards: [card("a", "Interview")],
    });
    fireEvent.change(screen.getByLabelText("Backup file"), {
      target: { files: [new File([backup], "backup.json")] },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Restore" }));
    await shows(stats([0, 0, 1, 0, 0], 1, "100% (1 of 1)"));
  });

  it.each(["offer", "active"])(
    "counts every card with status=%s",
    async (filter) => {
      query = `status=${filter}`;
      await seed(card("a"), card("b", "Offer"), card("c", "Rejected"));
      render(<BoardLoader />);
      await shows(stats([1, 0, 0, 1, 1], 3, "67% (2 of 3)"));
    },
  );

  it("is absent while the cards are loading", async () => {
    render(<BoardLoader />);
    expect(header()).toBeNull();
    await waitFor(() => expect(header()).not.toBeNull());
  });

  it("is absent when the cards cannot be read", async () => {
    window.localStorage.setItem(STORAGE_KEY, "{not json");
    render(<BoardLoader />);
    await screen.findByRole("alert");
    expect(header()).toBeNull();
  });

  it("goes away when a later read fails", async () => {
    await seed(card("a"));
    render(<BoardLoader />);
    await waitFor(() => expect(header()).not.toBeNull());
    await changeElsewhere("{not json");
    await screen.findByRole("alert");
    expect(header()).toBeNull();
  });

  it("is absent, not all zeros, when no stored entry can be read", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 2, cards: [{ id: "bad" }] }),
    );
    render(<BoardLoader />);
    await screen.findByText(/could not be read: 1/);
    expect(header()).toBeNull();
  });

  it("says when entries are left out of the counts", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 2, cards: [card("a"), { id: "bad" }] }),
    );
    render(<BoardLoader />);
    await shows(stats([1, 0, 0, 0, 0], 1, "0% (0 of 1)"));
    expect(header()).toHaveTextContent("Unreadable entries are not counted.");
  });
});
