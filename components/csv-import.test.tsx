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

const dialog = () => screen.findByRole("alertdialog", { name: "Import CSV?" });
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
    expect(trigger()).toHaveFocus();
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
    expect(trigger()).toHaveFocus();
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
    expect(trigger()).toHaveFocus();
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
