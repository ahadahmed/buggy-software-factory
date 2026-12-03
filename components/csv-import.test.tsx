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
import { MAX_CSV_BYTES } from "@/lib/card-schema";
import { getCardStore, type Card } from "@/lib/storage";
import { withTestCardStore } from "@/test/card-store-harness";

const harness = withTestCardStore();

// The filter and search the board reads from the URL.
let query = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query),
}));
afterEach(() => {
  query = "";
});

const HEADER = "Company,Role,Status,Link,Notes,Follow-up date";
const csv = (...rows: string[]) => [HEADER, ...rows, ""].join("\r\n");
const TWO = csv("Globex,Designer,Offer,,,", "Initech,Tester,Saved,,,");

const card = (overrides: Partial<Card> = {}): Card => ({
  id: "1",
  company: "Acme",
  role: "Engineer",
  link: "",
  notes: "",
  status: "Applied",
  ...overrides,
});

const everything = async () => ({
  cards: (await harness.database.client.execute("SELECT * FROM cards ORDER BY position")).rows,
  meta: (await harness.database.client.execute("SELECT * FROM meta")).rows,
});

// A board that already holds one card.
async function showBoard() {
  await getCardStore().addCard(card());
  render(<BoardLoader />);
  await screen.findByText("Acme");
}

const trigger = () => screen.getByRole("button", { name: "Import CSV" });

function chooseFile(contents: BlobPart | File, name = "jobs.csv") {
  const file =
    contents instanceof File
      ? contents
      : new File([contents], name, { type: "text/csv" });
  // A click focuses the button in the browser before the file chooser opens.
  trigger().focus();
  fireEvent.change(screen.getByLabelText("CSV file"), {
    target: { files: [file] },
  });
}

// The dialog once the file is checked and it asks for confirmation.
const dialog = async () => {
  await screen.findByRole("button", { name: /^Add \d[\d,]* cards?$/ });
  return screen.getByRole("alertdialog", { name: "Import CSV?" });
};
const button = (within_: HTMLElement, name: string) =>
  within(within_).getByRole("button", { name });
const notice = () => screen.getByRole("status", { name: "CSV import notice" });
const alert = async () => (await screen.findByRole("alert")).textContent;

describe("Import CSV", () => {
  it("says how many cards will be added, and adds them after confirmation", async () => {
    await showBoard();
    const before = (await everything()).cards;
    chooseFile(`﻿${TWO}`);

    const confirm = await dialog();
    expect(confirm).toHaveTextContent(
      "jobs.csv has 2 cards. They will be added to the shared board. The cards already there are not changed.",
    );
    expect(confirm).not.toHaveTextContent("same company and role");
    expect(button(confirm, "Cancel")).toHaveFocus();
    expect((await everything()).cards).toEqual(before);

    fireEvent.click(button(confirm, "Add 2 cards"));
    expect(await screen.findByText("Globex")).toBeInTheDocument();
    expect(screen.getByText("Initech")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(notice()).toHaveTextContent("Added 2 cards from jobs.csv.");
    await waitFor(() => expect(trigger()).toHaveFocus());
    expect((await everything()).cards.slice(0, 1)).toEqual(before);
    expect(await getCardStore().listCards()).toHaveLength(3);
  });

  it.each([
    ["one row", csv("acme ,ENGINEER,Saved,,,"), "1 of them has the same company and role as a card already on the board. It will be added as another card."],
    ["two rows", csv("Acme,Engineer,Saved,,,", "Acme,Engineer,Offer,,,"), "2 of them have the same company and role as a card already on the board. They will be added as extra cards."],
  ])("warns when %s matches a card on the board, and still adds", async (_, file, warning) => {
    await showBoard();
    chooseFile(file);
    const confirm = await dialog();
    expect(confirm).toHaveTextContent(warning);
    fireEvent.click(within(confirm).getByRole("button", { name: /^Add \d+ cards?$/ }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect((await getCardStore().listCards()).length).toBeGreaterThan(1);
  });

  it.each(["Cancel button", "Escape key"])("changes nothing on the %s", async (way) => {
    await showBoard();
    const before = await everything();
    chooseFile(TWO);
    const confirm = await dialog();
    if (way === "Escape key") fireEvent.keyDown(confirm, { key: "Escape" });
    else fireEvent.click(button(confirm, "Cancel"));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(trigger()).toHaveFocus());
    expect(await everything()).toEqual(before);
    expect(notice()).toBeEmptyDOMElement();
  });

  it.each([
    [
      "an invalid row",
      csv("Globex,Designer,Offer,,,", "Initech,,Saved,,,"),
      "Row 3, column Role: Role is required.",
    ],
    ["a wrong header", "Name,Job\r\nGlobex,Designer\r\n", `The first row must be exactly: ${HEADER}`],
    [
      "broken quoting",
      csv("Globex,Designer,Offer,,,", 'Initech,"Tester,Saved,,,'),
      "Row 3, column Role: a quoted value is never closed.",
    ],
    [
      "text that is not UTF-8",
      new Uint8Array([...new TextEncoder().encode(`${HEADER}\r\nZ`), 0xfc, 0x72]),
      "The file is not UTF-8 text. Save it as CSV UTF-8, then try again.",
    ],
  ])("refuses a file with %s, shows why and changes nothing", async (_, file, reason) => {
    await showBoard();
    const before = await everything();
    chooseFile(file);
    expect(await alert()).toBe(`Could not import jobs.csv. ${reason} Nothing was changed.`);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(trigger()).toHaveFocus());
    expect(await everything()).toEqual(before);
  });

  it("refuses a file that is too large without sending it", async () => {
    await showBoard();
    const plan = vi.spyOn(harness.transport, "planCsvImport");
    chooseFile(csv(...Array<string>(50).fill(`a,b,Saved,,${"x".repeat(MAX_CSV_BYTES / 50)},`)));
    expect(await alert()).toContain("The file is too large to import at once");
    expect(plan).not.toHaveBeenCalled();
  });

  it("says when the file cannot be read", async () => {
    await showBoard();
    const file = new File([TWO], "jobs.csv");
    file.arrayBuffer = () => Promise.reject(new Error("gone"));
    chooseFile(file);
    expect(await alert()).toBe("Could not read jobs.csv. Nothing was changed.");
  });

  it("clears a refusal when another file is chosen", async () => {
    await showBoard();
    chooseFile("nope");
    await screen.findByRole("alert");
    chooseFile(TWO);
    await dialog();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says when the file cannot be checked", async () => {
    await showBoard();
    harness.failWrites();
    chooseFile(TWO);
    expect(await alert()).toBe(
      "Could not check jobs.csv. Check your connection. Nothing was changed.",
    );
  });

  it("keeps the dialog after a failed write, and a retry adds the cards once", async () => {
    await showBoard();
    const before = await everything();
    chooseFile(TWO);
    const confirm = await dialog();
    harness.failWrites();
    fireEvent.click(button(confirm, "Add 2 cards"));
    expect((await within(confirm).findByRole("alert")).textContent).toBe(
      "Could not confirm the import. Check your connection and try again. The cards are added all together or not at all, and trying again here does not add them twice.",
    );
    expect(await everything()).toEqual(before);

    vi.restoreAllMocks();
    fireEvent.click(button(confirm, "Add 2 cards"));
    await screen.findByText("Globex");
    expect(await getCardStore().listCards()).toHaveLength(3);
  });

  it("adds the cards once when the answer to the first try is lost", async () => {
    await showBoard();
    chooseFile(TWO);
    const confirm = await dialog();
    const send = harness.transport.importCsv;
    vi.spyOn(harness.transport, "importCsv").mockImplementationOnce(async (...args) => {
      await send(...args);
      throw new TypeError("Failed to fetch");
    });
    fireEvent.click(button(confirm, "Add 2 cards"));
    await within(confirm).findByRole("alert");
    fireEvent.click(button(confirm, "Add 2 cards"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(await getCardStore().listCards()).toHaveLength(3);
  });

  it("sends one request for a double click, and cannot be cancelled meanwhile", async () => {
    await showBoard();
    chooseFile(TWO);
    const confirm = await dialog();
    const send = harness.transport.importCsv;
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const spy = vi.spyOn(harness.transport, "importCsv").mockImplementation(async (...args) => {
      await held;
      return send(...args);
    });
    const add = button(confirm, "Add 2 cards");
    act(() => {
      add.click();
      add.click();
    });
    expect(button(confirm, "Adding…")).toHaveAttribute("aria-disabled", "true");
    expect(button(confirm, "Cancel")).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button(confirm, "Cancel"));
    fireEvent.keyDown(confirm, { key: "Escape" });
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    await act(async () => release());
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(spy).toHaveBeenCalledTimes(1);
    expect(await getCardStore().listCards()).toHaveLength(3);
  });

  it("says when the board filled up after the file was chosen", async () => {
    await showBoard();
    chooseFile(TWO);
    const confirm = await dialog();
    await harness.database.store.addCards(
      Array.from({ length: 4_998 }, (_, i) => card({ id: `other-${i}` })),
    );
    fireEvent.click(button(confirm, "Add 2 cards"));
    expect((await within(confirm).findByRole("alert")).textContent).toBe(
      "The board keeps at most 5,000 cards. It has 4,999 and the file has 2. Nothing was added.",
    );
  });

  it("is turned off while the cards cannot be loaded", async () => {
    harness.failReads();
    render(<BoardLoader />);
    await screen.findByRole("alert");
    expect(trigger()).toBeDisabled();
  });
});

describe("importing while the board is filtered", () => {
  const filterNotice = () => screen.getByRole("status", { name: "Filter notice" });

  async function importTwo() {
    await screen.findByRole("button", { name: "Add your first card" });
    chooseFile(TWO);
    fireEvent.click(button(await dialog(), "Add 2 cards"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  }

  it("says how many imported cards are hidden, until the view changes", async () => {
    query = "status=offer";
    const { rerender } = render(<BoardLoader />);
    await importTwo();

    expect(screen.getByText("Globex")).toBeInTheDocument();
    expect(screen.queryByText("Initech")).toBeNull();
    expect(filterNotice()).toHaveTextContent(
      "1 of the 2 imported cards is hidden by the filter.",
    );
    // The filter stays as the user set it.
    expect(screen.getByLabelText("Show")).toHaveValue("offer");

    query = "";
    rerender(<BoardLoader />);
    expect(screen.getByText("Initech")).toBeInTheDocument();
    expect(filterNotice()).toBeEmptyDOMElement();
  });

  it("says when the search hides them", async () => {
    query = "q=zzz";
    render(<BoardLoader />);
    await importTwo();
    expect(filterNotice()).toHaveTextContent(
      "2 of the 2 imported cards are hidden by the search.",
    );
  });
});

// Holds back the answer to the next check of a file.
function holdPlan() {
  const send = harness.transport.planCsvImport;
  let release!: (failure?: Error) => void;
  const held = new Promise<Error | undefined>((resolve) => (release = resolve));
  const spy = vi
    .spyOn(harness.transport, "planCsvImport")
    .mockImplementationOnce(async (...args) => {
      const failure = await held;
      if (failure) throw failure;
      return send(...args);
    });
  return {
    sent: () => waitFor(() => expect(spy).toHaveBeenCalled()),
    answer: (failure?: Error) => act(async () => release(failure)),
  };
}

describe("while the file is checked", () => {
  const checking = () => screen.getByRole("alertdialog", { name: "Import CSV?" });

  it("says so in a dialog that holds focus, with nothing to confirm yet", async () => {
    await showBoard();
    const plan = holdPlan();
    chooseFile(TWO);

    expect(checking()).toHaveTextContent("Checking jobs.csv…");
    expect(button(checking(), "Cancel")).toHaveFocus();
    expect(within(checking()).queryByRole("button", { name: /^Add/ })).toBeNull();

    await plan.sent();
    await plan.answer();
    const confirm = await dialog();
    expect(confirm).toHaveTextContent("jobs.csv has 2 cards.");
    expect(confirm).not.toHaveTextContent("Checking");
    expect(button(confirm, "Cancel")).toHaveFocus();
  });

  it.each([
    ["answer", undefined],
    ["failure", new TypeError("Failed to fetch")],
  ])("is abandoned by Cancel, and a late %s is ignored", async (_, failure) => {
    await showBoard();
    const before = await everything();
    const plan = holdPlan();
    chooseFile(TWO);
    await plan.sent();
    fireEvent.click(button(checking(), "Cancel"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(trigger()).toHaveFocus());

    fireEvent.click(screen.getByRole("button", { name: "Add card" }));
    const company = screen.getByLabelText("Company");
    expect(company).toHaveFocus();
    await plan.answer(failure);
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(company).toHaveFocus();
    expect(await everything()).toEqual(before);
  });
});

describe("a file cancelled while it is read", () => {
  it("is not sent to the server", async () => {
    await showBoard();
    const plan = vi.spyOn(harness.transport, "planCsvImport");
    let read!: (bytes: ArrayBuffer) => void;
    const file = new File([TWO], "jobs.csv");
    file.arrayBuffer = () => new Promise<ArrayBuffer>((resolve) => (read = resolve));
    chooseFile(file);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await act(async () => read(new TextEncoder().encode(TWO).buffer as ArrayBuffer));

    expect(plan).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

const LOAD_ALERT = /^Could not load your saved cards|^The saved cards (could not be read|were written)/;
// The message the board shows in place of the cards.
const boardAlert = () =>
  screen
    .getAllByRole("alert")
    .find((element) => element.hasAttribute("tabindex") && LOAD_ALERT.test(element.textContent!));

describe("focus when the board stops loading", () => {
  it("goes to the message when the cards cannot be read after the import", async () => {
    await showBoard();
    chooseFile(TWO);
    const confirm = await dialog();
    vi.spyOn(harness.transport, "readBoard").mockRejectedValue(new TypeError("Failed to fetch"));
    fireEvent.click(button(confirm, "Add 2 cards"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(boardAlert()).toHaveFocus());
    expect(notice()).toHaveTextContent("Added 2 cards from jobs.csv.");
  });

  it("goes to the message when reading already failed before the import", async () => {
    await showBoard();
    chooseFile(TWO);
    const confirm = await dialog();
    vi.spyOn(harness.transport, "readBoard").mockRejectedValue(new TypeError("Failed to fetch"));
    // A change elsewhere makes the board read, and fail, under the dialog.
    await harness.elsewhere((server) => server.addCard(card({ id: "2", company: "Hooli" })));
    expect(trigger()).toBeDisabled();
    // The re-read after the import fails with the same message.
    fireEvent.click(button(confirm, "Add 2 cards"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(boardAlert()).toHaveFocus());
  });

  it.each(["Cancel button", "Escape key"])(
    "goes to the message on the %s after the data changed under the dialog",
    async (way) => {
      await showBoard();
      chooseFile(TWO);
      const confirm = await dialog();
      await harness.elsewhere(() => harness.sql("UPDATE meta SET data_version = 'x'"));
      expect(trigger()).toBeDisabled();
      if (way === "Escape key") fireEvent.keyDown(confirm, { key: "Escape" });
      else fireEvent.click(button(confirm, "Cancel"));
      await waitFor(() => expect(boardAlert()).toHaveFocus());
    },
  );
});

describe("saved data this app cannot write", () => {
  const NEWER =
    "The saved cards were written by a newer version of this app. Nothing was changed. Reload the page.";
  const UNREADABLE =
    "The saved cards could not be read. Nothing was changed. Use Download backup to keep them as they are, then Restore backup or Start an empty board, and import the file again.";
  const cases = [
    ["newer", "99", NEWER, NEWER],
    ["unreadable", "'x'", UNREADABLE, `Cancel this import. ${UNREADABLE}`],
  ] as const;

  const rows = async () => (await everything()).cards;
  const breakData = (version: string) =>
    harness.sql(`UPDATE meta SET data_version = ${version}`);

  it.each(cases)(
    "is explained when checking a file finds %s data",
    async (kind, version, message) => {
      await showBoard();
      const before = await rows();
      await breakData(version);
      chooseFile(TWO);

      expect(await screen.findByText(message)).toHaveAttribute("role", "alert");
      expect(screen.queryByRole("alertdialog")).toBeNull();
      // The board reads again, so it shows the state and the ways out of it.
      await waitFor(() => expect(boardAlert()).toHaveFocus());
      expect(
        screen.queryByRole("button", { name: "Start an empty board" }) !== null,
      ).toBe(kind === "unreadable");
      expect(await rows()).toEqual(before);
    },
  );

  it.each(cases)(
    "is explained when confirming finds %s data",
    async (_, version, __, message) => {
      await showBoard();
      const before = await rows();
      chooseFile(TWO);
      const confirm = await dialog();
      await breakData(version);
      fireEvent.click(button(confirm, "Add 2 cards"));

      expect((await within(confirm).findByRole("alert")).textContent).toBe(message);
      await waitFor(() => expect(trigger()).toBeDisabled());
      fireEvent.click(button(confirm, "Cancel"));
      await waitFor(() => expect(boardAlert()).toHaveFocus());
      expect(await rows()).toEqual(before);
    },
  );
});

describe("matches that changed after the file was checked", () => {
  const globex = card({ id: "g", company: "Globex", role: "Designer" });
  const CHANGED =
    "The cards on the board that match this file changed after it was checked. Nothing was added.";
  const count = async () => (await getCardStore().listCards()).length;

  it("asks again when there are more, and adds after a second confirmation", async () => {
    await showBoard();
    chooseFile(TWO);
    const confirm = await dialog();
    expect(confirm).not.toHaveTextContent("same company and role");
    await harness.database.store.addCard(globex);

    fireEvent.click(button(confirm, "Add 2 cards"));
    expect((await within(confirm).findByRole("alert")).textContent).toBe(
      `${CHANGED} Confirm again to add the cards, or cancel.`,
    );
    expect(confirm).toHaveTextContent("1 of them has the same company and role");
    expect(button(confirm, "Cancel")).toHaveFocus();
    expect(await count()).toBe(2);

    await waitFor(() =>
      expect(button(confirm, "Add 2 cards")).toHaveAttribute("aria-disabled", "false"),
    );
    fireEvent.click(button(confirm, "Add 2 cards"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(await count()).toBe(4);
  });

  it("asks again when there are none left", async () => {
    await getCardStore().addCard(globex);
    await showBoard();
    chooseFile(TWO);
    const confirm = await dialog();
    expect(confirm).toHaveTextContent("1 of them has the same company and role");
    await harness.database.store.deleteCard("g", globex);

    fireEvent.click(button(confirm, "Add 2 cards"));
    expect((await within(confirm).findByRole("alert")).textContent).toBe(
      `${CHANGED} None of them match a card now. Confirm again to add the cards, or cancel.`,
    );
    expect(confirm).not.toHaveTextContent("same company and role");
    expect(await count()).toBe(1);
  });
});
