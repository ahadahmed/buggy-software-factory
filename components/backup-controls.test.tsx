import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore, type Card } from "@/lib/storage";
import { STORAGE_KEY } from "@/lib/storage/local-storage-adapter";

const card = (overrides: Partial<Card> = {}): Card => ({
  id: "1",
  company: "Acme",
  role: "Engineer",
  link: "",
  notes: "",
  status: "Applied",
  ...overrides,
});

const backupOf = (cards: unknown[], version = 2) =>
  JSON.stringify({ app: "job-tracker", version, cards });

const raw = () => window.localStorage.getItem(STORAGE_KEY);

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

function chooseFile(contents: string | File, name = "backup.json") {
  const file =
    typeof contents === "string"
      ? new File([contents], name, { type: "application/json" })
      : contents;
  fireEvent.change(screen.getByLabelText("Backup file"), {
    target: { files: [file] },
  });
}

// Captures what a download would save.
let downloaded: { name: string; blob: Blob } | undefined;

beforeEach(() => {
  downloaded = undefined;
  let blob: Blob | undefined;
  vi.stubGlobal(
    "URL",
    Object.assign(class extends URL {}, {
      createObjectURL: (value: Blob) => {
        blob = value;
        return "blob:backup";
      },
      revokeObjectURL: () => {},
    }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
    function (this: HTMLAnchorElement) {
      downloaded = { name: this.download, blob: blob! };
    },
  );
});

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Download backup", () => {
  it("saves every stored entry as JSON", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 2, cards: [card(), { id: "bad" }] }),
    );
    render(<BoardLoader />);
    await screen.findByText("Acme");
    click("Download backup");

    await waitFor(() => expect(downloaded).toBeDefined());
    expect(downloaded!.name).toMatch(/^job-cards-backup-\d{4}-\d{2}-\d{2}\.json$/);
    expect(downloaded!.blob.type).toBe("application/json");
    expect(JSON.parse(await downloaded!.blob.text()).cards).toEqual([
      card(),
      { id: "bad" },
    ]);
    expect(screen.getByRole("status", { name: "Backup notice" })).toHaveTextContent(
      "This backup includes 1 saved entry that could not be read. Restore backup refuses the file until that entry is fixed or removed.",
    );
  });

  it("warns that repeated ids make the backup unrestorable", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 2, cards: [card(), card({ company: "Globex" })] }),
    );
    render(<BoardLoader />);
    await screen.findByText("Acme");
    click("Download backup");
    await waitFor(() => expect(downloaded).toBeDefined());
    expect(screen.getByRole("status", { name: "Backup notice" })).toHaveTextContent(
      "includes 1 saved entry that could not be read",
    );
  });

  it("gives no warning for a backup that restores", async () => {
    await getCardStore().saveCard(card());
    render(<BoardLoader />);
    await screen.findByText("Acme");
    click("Download backup");
    await waitFor(() => expect(downloaded).toBeDefined());
    expect(screen.getByRole("status", { name: "Backup notice" })).toBeEmptyDOMElement();
  });

  it("saves unreadable data exactly as stored", async () => {
    window.localStorage.setItem(STORAGE_KEY, "{not json");
    render(<BoardLoader />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Download backup",
    );
    click("Download backup");

    await waitFor(() => expect(downloaded).toBeDefined());
    expect(downloaded!.name).toMatch(/^job-cards-raw-\d{4}-\d{2}-\d{2}\.txt$/);
    expect(await downloaded!.blob.text()).toBe("{not json");
    expect(raw()).toBe("{not json");
  });

  it("saves data from a newer version exactly as stored", async () => {
    const text = JSON.stringify({ version: 99, cards: [] });
    window.localStorage.setItem(STORAGE_KEY, text);
    render(<BoardLoader />);
    await screen.findByRole("alert");
    click("Download backup");

    await waitFor(() => expect(downloaded).toBeDefined());
    expect(await downloaded!.blob.text()).toBe(text);
  });

  it("says so when storage cannot be read at all", async () => {
    render(<BoardLoader />);
    await screen.findByRole("button", { name: "Add your first card" });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    click("Download backup");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not download a backup",
    );
    expect(downloaded).toBeUndefined();
  });
});

describe("Restore backup", () => {
  it("restores the same cards in an empty browser after confirmation", async () => {
    const cards = [card(), card({ id: "2", company: "Globex", status: "Offer" })];
    render(<BoardLoader />);
    await screen.findByRole("button", { name: "Add your first card" });
    chooseFile(backupOf(cards));

    const dialog = await screen.findByRole("alertdialog", {
      name: "Restore backup?",
    });
    expect(dialog).toHaveTextContent("backup.json has 2 cards.");
    expect(dialog).toHaveTextContent("They replace the 0 cards saved in this browser.");
    expect(raw()).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "Restore" }));
    const offer = await screen.findByRole("region", { name: "Offer" });
    expect(within(offer).getByText("Globex")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("status", { name: "Backup notice" })).toHaveTextContent(
      "Restored 2 cards from backup.json.",
    );
    expect(await getCardStore().listCards()).toEqual(cards);
  });

  it("says what it replaces, and changes nothing when cancelled", async () => {
    await getCardStore().saveCard(card());
    const before = raw();
    render(<BoardLoader />);
    await screen.findByText("Acme");
    chooseFile(backupOf([card({ id: "9", company: "Globex" })]));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("backup.json has 1 card.");
    expect(dialog).toHaveTextContent("They replace the 1 card saved in this browser.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(raw()).toBe(before);
    expect(screen.getByText("Acme")).toBeInTheDocument();
  });

  it.each([
    ["is not JSON", "hello", "not valid JSON"],
    ["is cut off", backupOf([card(), card({ id: "2" })]).slice(0, 40), "not valid JSON"],
    ["has no card list", JSON.stringify({ version: 2 }), "no list of cards"],
    ["is from a newer version", backupOf([card()], 99), "newer version of this app"],
    [
      "has one invalid card among valid ones",
      backupOf([card({ id: "ok" }), { ...card(), status: "Ghosted" }]),
      "Card 2 in the file is not valid",
    ],
    ["repeats an id", backupOf([card(), card()]), "share the id"],
  ])("changes nothing when the file %s", async (_, text, reason) => {
    await getCardStore().saveCard(card({ id: "kept", company: "Kept Co" }));
    const before = raw();
    render(<BoardLoader />);
    await screen.findByText("Kept Co");
    chooseFile(text);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not restore backup.json.");
    expect(alert).toHaveTextContent(reason);
    expect(alert).toHaveTextContent("Nothing was changed.");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(raw()).toBe(before);
    expect(screen.getByText("Kept Co")).toBeInTheDocument();
  });

  it("changes nothing when storage fails while checking what it replaces", async () => {
    render(<BoardLoader />);
    await screen.findByRole("button", { name: "Add your first card" });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    const write = vi.spyOn(Storage.prototype, "setItem");
    chooseFile(backupOf([card()]));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not restore the backup. Check that this browser allows site storage. Nothing was changed.",
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(write).not.toHaveBeenCalled();
  });

  it("changes nothing when the file cannot be read", async () => {
    await getCardStore().saveCard(card());
    const before = raw();
    render(<BoardLoader />);
    await screen.findByText("Acme");
    const file = new File(["x"], "broken.json");
    file.text = () => Promise.reject(new DOMException("gone", "NotReadableError"));
    chooseFile(file);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not read broken.json. Nothing was changed.",
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(raw()).toBe(before);
  });

  it("changes nothing when the saved cards change before it is confirmed", async () => {
    await getCardStore().saveCard(card());
    render(<BoardLoader />);
    await screen.findByText("Acme");
    chooseFile(backupOf([card({ id: "9" })]));
    const dialog = await screen.findByRole("alertdialog");

    // As if another tab saved a card while the dialog was open.
    await getCardStore().saveCard(card({ id: "2", company: "Globex" }));
    const changed = raw();
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Your saved cards changed after you chose the file. Nothing was changed.",
    );
    expect(raw()).toBe(changed);
  });

  it("keeps the dialog open and the data when the write fails", async () => {
    await getCardStore().saveCard(card());
    const before = raw();
    render(<BoardLoader />);
    await screen.findByText("Acme");
    chooseFile(backupOf([card({ id: "9" })]));
    const dialog = await screen.findByRole("alertdialog");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Could not restore the backup",
    );
    expect(raw()).toBe(before);
  });

  it("lets the same file be chosen again", async () => {
    render(<BoardLoader />);
    await screen.findByRole("button", { name: "Add your first card" });
    // A browser fires no change event for the file already chosen, unless the
    // input was cleared. jsdom does not keep a file's value, so watch the reset.
    const values: string[] = [];
    Object.defineProperty(screen.getByLabelText("Backup file"), "value", {
      configurable: true,
      get: () => "",
      set: (value: string) => values.push(value),
    });
    chooseFile("hello");
    await screen.findByRole("alert");
    expect(values).toEqual([""]);
  });

  it("opens the file picker from the Restore backup button", async () => {
    render(<BoardLoader />);
    await screen.findByRole("button", { name: "Add your first card" });
    const picker = vi.spyOn(HTMLInputElement.prototype, "click");
    click("Restore backup");
    expect(picker.mock.contexts[0]).toBe(screen.getByLabelText("Backup file"));
  });
});

describe("Recovering an unreadable board", () => {
  it("restores a backup over data it cannot read", async () => {
    window.localStorage.setItem(STORAGE_KEY, "{not json");
    render(<BoardLoader />);
    await screen.findByRole("alert");
    chooseFile(backupOf([card()]));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(
      "They replace your saved data, which this app cannot read.",
    );
    expect(raw()).toBe("{not json");
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore" }));

    expect(await screen.findByText("Acme")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add card" })).toBeEnabled();
  });

  it("says a restore replaces data from a newer version, which a reload may recover", async () => {
    const text = JSON.stringify({ version: 99, cards: [] });
    window.localStorage.setItem(STORAGE_KEY, text);
    render(<BoardLoader />);
    await screen.findByRole("alert");
    chooseFile(backupOf([card()]));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(
      "They replace your saved data, which a newer version of this app wrote. Reloading the page may load that version and recover it.",
    );
    expect(dialog).not.toHaveTextContent("cannot read");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(raw()).toBe(text);
  });

  it("starts an empty board only after confirmation", async () => {
    window.localStorage.setItem(STORAGE_KEY, "{not json");
    render(<BoardLoader />);
    await screen.findByRole("alert");

    click("Start an empty board");
    let dialog = await screen.findByRole("alertdialog", { name: "Start an empty board?" });
    expect(dialog).toHaveTextContent("which this app cannot read, will be deleted");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(raw()).toBe("{not json");

    // A real click focuses the button. It is gone after the reset, so focus
    // must go somewhere usable.
    screen.getByRole("button", { name: "Start an empty board" }).focus();
    click("Start an empty board");
    dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Start over" }));

    expect(
      await screen.findByRole("button", { name: "Add your first card" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start an empty board" })).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Add card" })).toHaveFocus(),
    );
    expect(JSON.parse(raw()!).cards).toEqual([]);
  });

  it("offers recovery when the data becomes unreadable after the load", async () => {
    await getCardStore().saveCard(card());
    render(<BoardLoader />);
    await screen.findByText("Acme");
    window.localStorage.setItem(STORAGE_KEY, "null");
    click("Move Acme, Engineer to");
    click("Offer");

    expect(
      await screen.findByRole("button", { name: "Start an empty board" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Saved" })).toBeNull();
    expect(raw()).toBe("null");

    // After a restore, the failed move's message must not come back.
    chooseFile(backupOf([card({ company: "Globex" })]));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore" }));
    expect(await screen.findByText("Globex")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("drops the failed move's message after starting an empty board", async () => {
    await getCardStore().saveCard(card());
    render(<BoardLoader />);
    await screen.findByText("Acme");
    window.localStorage.setItem(STORAGE_KEY, "null");
    click("Move Acme, Engineer to");
    click("Offer");

    await screen.findByRole("button", { name: "Start an empty board" });
    click("Start an empty board");
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Start over" }));
    expect(
      await screen.findByRole("button", { name: "Add your first card" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says so when an empty board cannot be planned", async () => {
    window.localStorage.setItem(STORAGE_KEY, "{not json");
    render(<BoardLoader />);
    await screen.findByRole("alert");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    click("Start an empty board");

    expect(
      await screen.findByText(
        "Could not start an empty board. Check that this browser allows site storage. Nothing was changed.",
      ),
    ).toHaveAttribute("role", "alert");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    vi.restoreAllMocks();
    expect(raw()).toBe("{not json");
  });

  it("starts no empty board when the data changed before it is confirmed", async () => {
    window.localStorage.setItem(STORAGE_KEY, "{not json");
    render(<BoardLoader />);
    await screen.findByRole("alert");
    click("Start an empty board");
    const dialog = await screen.findByRole("alertdialog");

    // As if another tab wrote while the dialog was open.
    window.localStorage.setItem(STORAGE_KEY, "{still not json");
    fireEvent.click(within(dialog).getByRole("button", { name: "Start over" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Your saved cards changed, perhaps in another tab. Nothing was changed.",
    );
    expect(raw()).toBe("{still not json");
  });

  it.each([
    ["a readable board", JSON.stringify({ version: 2, cards: [card()] })],
    ["data from a newer version", JSON.stringify({ version: 99, cards: [] })],
  ])("offers no empty board for %s", async (_, text) => {
    window.localStorage.setItem(STORAGE_KEY, text);
    render(<BoardLoader />);
    await waitFor(() =>
      expect(
        screen.queryByText("Acme") ?? screen.queryByRole("alert"),
      ).not.toBeNull(),
    );
    expect(screen.queryByRole("button", { name: "Start an empty board" })).toBeNull();
  });
});
