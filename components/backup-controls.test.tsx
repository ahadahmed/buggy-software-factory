import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
  act,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { MAX_BACKUP_BYTES } from "@/lib/card-schema";
import { getCardStore, type Card } from "@/lib/storage";
import { withTestCardStore } from "@/test/card-store-harness";
import { TEST_TIME } from "@/test/test-database";

const harness = withTestCardStore();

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

// Everything stored, to show that a refused change wrote nothing.
const everything = async () => ({
  cards: (await harness.database.client.execute("SELECT * FROM cards ORDER BY position")).rows,
  meta: (await harness.database.client.execute("SELECT * FROM meta")).rows,
});

const insertRow = (id: string, status: string) =>
  harness.sql(
    `INSERT INTO cards VALUES ('${id}', 'Bad Co', 'Dev', '', '', '${status}', NULL, 99, '[]')`,
  );
const breakVersion = (version = "'x'") =>
  harness.sql(`UPDATE meta SET data_version = ${version}`);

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
  vi.unstubAllGlobals();
});

describe("Download backup", () => {
  it("saves every stored entry as JSON", async () => {
    await getCardStore().addCard(card());
    await insertRow("bad", "Ghosted");
    render(<BoardLoader />);
    await screen.findByText("Acme");
    click("Download backup");

    await waitFor(() => expect(downloaded).toBeDefined());
    expect(downloaded!.name).toMatch(/^job-cards-backup-\d{4}-\d{2}-\d{2}\.json$/);
    expect(downloaded!.blob.type).toBe("application/json");
    expect(JSON.parse(await downloaded!.blob.text()).cards).toEqual([
      { ...card(), history: [{ status: card().status, at: TEST_TIME }] },
      expect.objectContaining({ id: "bad", status: "Ghosted" }),
    ]);
    expect(screen.getByRole("status", { name: "Backup notice" })).toHaveTextContent(
      "This backup includes 1 saved entry that could not be read. Restore backup refuses the file until that entry is fixed or removed.",
    );
  });

  it("gives no warning for a backup that restores", async () => {
    await getCardStore().addCard(card());
    render(<BoardLoader />);
    await screen.findByText("Acme");
    click("Download backup");
    await waitFor(() => expect(downloaded).toBeDefined());
    expect(screen.getByRole("status", { name: "Backup notice" })).toBeEmptyDOMElement();
  });

  it.each([
    ["unreadable data", "'x'"],
    ["data from a newer version", "99"],
  ])("saves %s as the raw rows, and changes nothing", async (_, version) => {
    await getCardStore().addCard(card());
    await breakVersion(version);
    const before = await everything();
    render(<BoardLoader />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Download backup");
    click("Download backup");

    await waitFor(() => expect(downloaded).toBeDefined());
    expect(downloaded!.name).toMatch(/^job-cards-raw-\d{4}-\d{2}-\d{2}\.txt$/);
    expect(JSON.parse(await downloaded!.blob.text()).cards).toEqual([
      expect.objectContaining({ id: "1", company: "Acme" }),
    ]);
    expect(await everything()).toEqual(before);
  });

  it("warns when the backup is too large to restore", async () => {
    // Long notes, each within the limit, add up to more than a restore takes.
    const notes = "x".repeat(19_000);
    const count = Math.ceil(MAX_BACKUP_BYTES / notes.length) + 1;
    for (let i = 0; i < count; i++) {
      await harness.sql(
        `INSERT INTO cards VALUES ('${i}', 'Co ${i}', 'Dev', '', '${notes}', 'Saved', NULL, ${i}, '[]')`,
      );
    }
    render(<BoardLoader />);
    await screen.findByText("Co 0");
    click("Download backup");
    await waitFor(() => expect(downloaded).toBeDefined());
    expect(screen.getByRole("status", { name: "Backup notice" })).toHaveTextContent(
      "This backup is larger than Restore backup takes, so it cannot be restored as one file. Keep it as a copy of your cards.",
    );
  });

  it("says so when the server cannot be reached", async () => {
    render(<BoardLoader />);
    await screen.findByRole("button", { name: "Add your first card" });
    harness.failReads();
    click("Download backup");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not download a backup",
    );
    expect(downloaded).toBeUndefined();
  });
});

describe("Restore backup", () => {
  it("restores the same cards in an empty database after confirmation", async () => {
    const cards = [card(), card({ id: "2", company: "Globex", status: "Offer" })];
    render(<BoardLoader />);
    await screen.findByRole("button", { name: "Add your first card" });
    chooseFile(backupOf(cards));

    const dialog = await screen.findByRole("alertdialog", {
      name: "Restore backup?",
    });
    expect(dialog).toHaveTextContent("backup.json has 2 cards.");
    expect(dialog).toHaveTextContent("They replace the 0 cards on the shared board.");
    expect(await getCardStore().listCards()).toEqual([]);

    fireEvent.click(within(dialog).getByRole("button", { name: "Restore" }));
    const offer = await screen.findByRole("region", { name: "Offer" });
    expect(await within(offer).findByText("Globex")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("status", { name: "Backup notice" })).toHaveTextContent(
      "Restored 2 cards from backup.json.",
    );
    // A version 2 backup: the cards have no history.
    expect(await getCardStore().listCards()).toEqual(
      cards.map((c) => ({ ...c, history: [] })),
    );
  });

  it("restores once when Restore is clicked twice on a slow connection", async () => {
    const send = harness.transport.applyRestore;
    let answer!: () => void;
    const slow = new Promise<void>((resolve) => (answer = resolve));
    const applyRestore = vi
      .spyOn(harness.transport, "applyRestore")
      .mockImplementation(async (text, snapshot) => {
        await slow;
        return send(text, snapshot);
      });
    render(<BoardLoader />);
    await screen.findByRole("button", { name: "Add your first card" });
    chooseFile(backupOf([card()]));
    const dialog = await screen.findByRole("alertdialog");
    const restore = within(dialog).getByRole("button", { name: "Restore" });
    restore.focus();
    // Both before the next render.
    act(() => {
      restore.click();
      restore.click();
    });

    expect(restore).toHaveAttribute("aria-disabled", "true");
    expect(restore).toHaveFocus();
    await act(async () => answer());
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(applyRestore).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status", { name: "Backup notice" })).toHaveTextContent(
      "Restored 1 card from backup.json.",
    );
  });

  it("cannot be cancelled while the restore is running", async () => {
    const send = harness.transport.applyRestore;
    let answer!: () => void;
    const slow = new Promise<void>((resolve) => (answer = resolve));
    vi.spyOn(harness.transport, "applyRestore").mockImplementation(
      async (text, snapshot) => {
        await slow;
        return send(text, snapshot);
      },
    );
    render(<BoardLoader />);
    await screen.findByRole("button", { name: "Add your first card" });
    chooseFile(backupOf([card()]));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore" }));
    const cancel = within(dialog).getByRole("button", { name: "Cancel" });
    fireEvent.click(cancel);
    fireEvent.keyDown(dialog, { key: "Escape" });

    expect(screen.getByRole("alertdialog")).toBe(dialog);
    expect(cancel).toHaveAttribute("aria-disabled", "true");
    await act(async () => answer());
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("can be tried again after the restore fails", async () => {
    const applyRestore = vi
      .spyOn(harness.transport, "applyRestore")
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<BoardLoader />);
    await screen.findByRole("button", { name: "Add your first card" });
    chooseFile(backupOf([card()]));
    const dialog = await screen.findByRole("alertdialog");
    const restore = within(dialog).getByRole("button", { name: "Restore" });
    fireEvent.click(restore);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Could not restore the backup.",
    );
    expect(restore).toHaveAttribute("aria-disabled", "false");
    fireEvent.click(restore);

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(applyRestore).toHaveBeenCalledTimes(2);
    expect(await getCardStore().listCards()).toHaveLength(1);
  });

  it("says what it replaces, and changes nothing when cancelled", async () => {
    await getCardStore().addCard(card());
    await insertRow("bad", "Ghosted");
    const before = await everything();
    render(<BoardLoader />);
    await screen.findByText("Acme");
    chooseFile(backupOf([card({ id: "9", company: "Globex" })]));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("backup.json has 1 card.");
    expect(dialog).toHaveTextContent(
      "They replace the 1 card on the shared board and 1 saved entry that could not be read.",
    );
    expect(dialog).toHaveTextContent(
      "Restoring loses the status history recorded for 1 card on the board: backup.json does not have it.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(await everything()).toEqual(before);
    expect(screen.getByText("Acme")).toBeInTheDocument();
  });

  it("warns about no history when the file keeps all of it", async () => {
    await getCardStore().addCard(card());
    render(<BoardLoader />);
    await screen.findByText("Acme");
    const { text } = await getCardStore().exportBackup();
    chooseFile(text);
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("backup.json has 1 card.");
    expect(dialog).not.toHaveTextContent("status history");
  });

  it("warns when an older backup replaces cards that have history", async () => {
    await getCardStore().addCard(card());
    await getCardStore().addCard(card({ id: "2", company: "Globex" }));
    render(<BoardLoader />);
    await screen.findByText("Globex");
    chooseFile(backupOf([card(), card({ id: "2", company: "Globex" })], 2), "old.json");
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(
      "Restoring loses the status history recorded for 2 cards on the board: old.json does not have it.",
    );
  });

  it.each([
    [
      "is too large to restore",
      backupOf([card()]).padEnd(MAX_BACKUP_BYTES + 1),
      "too large",
    ],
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
    [
      "has a field that is too long",
      backupOf([card({ notes: "x".repeat(20_001) })]),
      "Card 1 in the file (Acme, Engineer) has notes longer than 20,000 characters",
    ],
  ])("changes nothing when the file %s", async (_, text, reason) => {
    await getCardStore().addCard(card({ id: "kept", company: "Kept Co" }));
    const before = await everything();
    render(<BoardLoader />);
    await screen.findByText("Kept Co");
    chooseFile(text);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not restore backup.json.");
    expect(alert).toHaveTextContent(reason);
    expect(alert).toHaveTextContent("Nothing was changed.");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(await everything()).toEqual(before);
    expect(screen.getByText("Kept Co")).toBeInTheDocument();
  });

  it("changes nothing when the server fails while checking what it replaces", async () => {
    render(<BoardLoader />);
    await screen.findByRole("button", { name: "Add your first card" });
    const before = await everything();
    harness.failWrites();
    chooseFile(backupOf([card()]));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not restore the backup. Check your connection. Nothing was changed.",
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(await everything()).toEqual(before);
  });

  it("changes nothing when the file cannot be read", async () => {
    await getCardStore().addCard(card());
    const before = await everything();
    render(<BoardLoader />);
    await screen.findByText("Acme");
    const file = new File(["x"], "broken.json");
    file.text = () => Promise.reject(new DOMException("gone", "NotReadableError"));
    chooseFile(file);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not read broken.json. Nothing was changed.",
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(await everything()).toEqual(before);
  });

  it("changes nothing when the saved cards change before it is confirmed", async () => {
    await getCardStore().addCard(card());
    render(<BoardLoader />);
    await screen.findByText("Acme");
    chooseFile(backupOf([card({ id: "9" })]));
    const dialog = await screen.findByRole("alertdialog");

    // As if another browser added a card while the dialog was open.
    await harness.database.store.addCard(card({ id: "2", company: "Globex" }));
    const changed = await everything();
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "The saved cards changed after you chose the file, perhaps in another browser. Nothing was changed.",
    );
    expect(await everything()).toEqual(changed);
  });

  it("keeps the dialog open and the data when the write fails", async () => {
    await getCardStore().addCard(card());
    const before = await everything();
    render(<BoardLoader />);
    await screen.findByText("Acme");
    chooseFile(backupOf([card({ id: "9" })]));
    const dialog = await screen.findByRole("alertdialog");
    harness.failWrites();
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Could not restore the backup",
    );
    expect(await everything()).toEqual(before);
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
    await breakVersion();
    const before = await everything();
    render(<BoardLoader />);
    await screen.findByRole("alert");
    chooseFile(backupOf([card()]));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(
      "They replace the saved data, which this app cannot read.",
    );
    expect(await everything()).toEqual(before);
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore" }));

    expect(await screen.findByText("Acme")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add card" })).toBeEnabled();
  });

  it("refuses to restore over data from a newer version", async () => {
    await getCardStore().addCard(card());
    await breakVersion("99");
    const before = await everything();
    render(<BoardLoader />);
    await screen.findByRole("alert");
    chooseFile(backupOf([card({ company: "Globex" })]));

    expect(
      await screen.findByText(/a restore would overwrite them. Nothing was changed/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(await everything()).toEqual(before);
  });

  it("starts an empty board only after confirmation", async () => {
    await getCardStore().addCard(card());
    await breakVersion();
    const before = await everything();
    render(<BoardLoader />);
    await screen.findByRole("alert");

    click("Start an empty board");
    let dialog = await screen.findByRole("alertdialog", { name: "Start an empty board?" });
    expect(dialog).toHaveTextContent("which this app cannot read, will be deleted");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(await everything()).toEqual(before);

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
    expect((await everything()).cards).toEqual([]);
  });

  it("offers recovery when the data becomes unreadable after the load", async () => {
    await getCardStore().addCard(card());
    render(<BoardLoader />);
    await screen.findByText("Acme");
    await breakVersion();
    const before = await everything();
    click("Move Acme, Engineer to");
    click("Offer");

    expect(
      await screen.findByRole("button", { name: "Start an empty board" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Saved" })).toBeNull();
    expect(await everything()).toEqual(before);

    // After a restore, the failed move's message must not come back.
    chooseFile(backupOf([card({ company: "Globex" })]));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore" }));
    expect(await screen.findByText("Globex")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("drops the failed move's message after starting an empty board", async () => {
    await getCardStore().addCard(card());
    render(<BoardLoader />);
    await screen.findByText("Acme");
    await breakVersion();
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
    await breakVersion();
    const before = await everything();
    render(<BoardLoader />);
    await screen.findByRole("alert");
    harness.failWrites();
    click("Start an empty board");

    expect(
      await screen.findByText(
        "Could not start an empty board. Check your connection. Nothing was changed.",
      ),
    ).toHaveAttribute("role", "alert");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(await everything()).toEqual(before);
  });

  it("starts no empty board when the data changed before it is confirmed", async () => {
    await breakVersion();
    render(<BoardLoader />);
    await screen.findByRole("alert");
    click("Start an empty board");
    const dialog = await screen.findByRole("alertdialog");

    // As if another browser changed the data while the dialog was open.
    await breakVersion("'y'");
    const changed = await everything();
    fireEvent.click(within(dialog).getByRole("button", { name: "Start over" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "The saved cards changed, perhaps in another browser. Nothing was changed.",
    );
    expect(await everything()).toEqual(changed);
  });

  it.each([
    ["a readable board", async () => {
      await getCardStore().addCard(card());
    }],
    ["data from a newer version", () => breakVersion("99")],
  ])("offers no empty board for %s", async (_, setUp) => {
    await setUp();
    render(<BoardLoader />);
    await waitFor(() =>
      expect(
        screen.queryByText("Acme") ?? screen.queryByRole("alert"),
      ).not.toBeNull(),
    );
    expect(screen.queryByRole("button", { name: "Start an empty board" })).toBeNull();
  });
});
