import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore } from "@/lib/storage";

let query = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query),
}));

afterEach(() => {
  cleanup();
  query = "";
  vi.restoreAllMocks();
  window.localStorage.clear();
});

const card = { role: "Dev", status: "Saved" as const, link: "", notes: "" };

async function renderWith(...companies: string[]) {
  for (const company of companies) {
    await getCardStore().saveCard({ ...card, id: company, company });
  }
  render(<BoardLoader />);
  await screen.findByText(companies[0]);
}

// fireEvent.click does not focus, so focus first, as a keyboard user would.
function press(element: HTMLElement) {
  element.focus();
  fireEvent.click(element);
}

const deleteButton = (company: string) =>
  screen.getByRole("button", { name: `Delete ${company}, Dev` });

async function confirmDelete(company: string) {
  press(deleteButton(company));
  press(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(screen.queryByText(company)).toBeNull();
}

const addCard = () => screen.getByRole("button", { name: "Add card" });

describe("focus after a delete", () => {
  it("moves to Add card", async () => {
    await renderWith("Acme", "Globex");
    await confirmDelete("Acme");
    await waitFor(() => expect(addCard()).toHaveFocus());
  });

  it("moves to Add card when the last card is deleted", async () => {
    await renderWith("Acme");
    await confirmDelete("Acme");
    await waitFor(() => expect(addCard()).toHaveFocus());
  });

  it("moves to Add card when the filtered view is left empty", async () => {
    query = "status=saved";
    await renderWith("Acme");
    await confirmDelete("Acme");
    await waitFor(() => expect(addCard()).toHaveFocus());
  });

  it("moves to Add card after another card was moved", async () => {
    await renderWith("Acme", "Globex");
    press(screen.getByRole("button", { name: "Move Acme, Dev to" }));
    press(screen.getByRole("button", { name: "Offer" }));
    const offer = screen.getByRole("region", { name: "Offer" });
    await within(offer).findByText("Acme");
    await confirmDelete("Globex");
    await waitFor(() => expect(addCard()).toHaveFocus());
  });

  it("stays in the confirmation when the delete fails", async () => {
    await renderWith("Acme");
    press(deleteButton("Acme"));
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    const dialog = screen.getByRole("alertdialog");
    press(within(dialog).getByRole("button", { name: "Delete" }));
    await within(dialog).findByRole("alert");
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it.each(["Cancel", "Escape"])("returns to the Delete button after %s", async (how) => {
    await renderWith("Acme");
    press(deleteButton("Acme"));
    const cancel = screen.getByRole("button", { name: "Cancel" });
    if (how === "Cancel") press(cancel);
    else fireEvent.keyDown(cancel, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(deleteButton("Acme")).toHaveFocus();
  });
});
