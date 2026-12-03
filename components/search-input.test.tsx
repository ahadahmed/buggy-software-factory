import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { getCardStore, type Card } from "@/lib/storage";
import { withTestCardStore } from "@/test/card-store-harness";

// Like Next.js, the hook follows pushState, replaceState and Back.
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
vi.mock("next/navigation", () => ({
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        () => window.location.search,
      ),
    ),
}));

beforeEach(() => {
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => {
      original(...args);
      changed();
    });
  }
});

const harness = withTestCardStore();

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

const visit = (url: string) => window.history.replaceState(null, "", url);

const seed = async (
  id: string,
  company: string,
  role: string,
  status: Card["status"] = "Saved",
) =>
  getCardStore().addCard({
    id,
    company,
    role,
    link: "",
    notes: "",
    status,
  });

const seedTwo = async () => {
  await seed("1", "Acme", "Engineer");
  await seed("2", "Globex", "Designer", "Offer");
};

const box = () => screen.getByRole("searchbox", { name: "Search" });
const search = (value: string) =>
  fireEvent.change(box(), { target: { value } });
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const notice = () => screen.getByRole("status", { name: "Filter notice" });

async function add(company: string) {
  click("Add card");
  fireEvent.change(screen.getByLabelText("Company"), {
    target: { value: company },
  });
  fireEvent.change(screen.getByLabelText("Role"), {
    target: { value: "Engineer" },
  });
  click("Save");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

describe("search", () => {
  it("shows only matching cards, and all again when cleared", async () => {
    await seedTwo();
    render(<BoardLoader />);
    await screen.findByText("Acme");

    search("DESIGN");
    expect(screen.queryByText("Acme")).toBeNull();
    expect(screen.getByText("Globex")).toBeInTheDocument();

    search("");
    expect(screen.getByText("Acme")).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("replaces the history entry and keeps the status", async () => {
    visit("/?status=offer");
    render(<BoardLoader />);
    const push = vi.mocked(window.history.pushState);

    search("g");
    search("gl o");
    expect(window.location.search).toBe("?status=offer&q=gl+o");
    expect(box()).toHaveValue("gl o");
    expect(push).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Show"), {
      target: { value: "all" },
    });
    expect(window.location.search).toBe("?q=gl+o");
  });

  it("reads both from the URL and applies them together", async () => {
    await seedTwo();
    await seed("3", "Globex", "Writer");
    visit("/?status=offer&q=glob");
    render(<BoardLoader />);
    expect(await screen.findByText("Designer")).toBeInTheDocument();
    expect(box()).toHaveValue("glob");
    expect(screen.queryByText("Writer")).toBeNull();
    expect(screen.queryByText("Acme")).toBeNull();
  });

  it("follows a URL changed from outside, as by Back", async () => {
    visit("/?q=one");
    render(<BoardLoader />);
    act(() => visit("/?q=two"));
    expect(box()).toHaveValue("two");
    act(() => visit("/"));
    expect(box()).toHaveValue("");
  });

  it("keeps counting every card in the stats", async () => {
    await seedTwo();
    visit("/?q=acme");
    render(<BoardLoader />);
    await screen.findByText("Acme");
    expect(
      screen.getByRole("group", { name: "Card statistics" }),
    ).toHaveTextContent("Total2");
  });

  it("exports every card while a search is active", async () => {
    await seedTwo();
    visit("/?q=acme");
    const blobs: Blob[] = [];
    URL.createObjectURL = (blob) => {
      blobs.push(blob as Blob);
      return "blob:test";
    };
    URL.revokeObjectURL = () => {};
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<BoardLoader />);
    await screen.findByText("Acme");
    click("Export CSV");
    const text = await blobs[0].text();
    expect(text).toContain("Acme");
    expect(text).toContain("Globex");
  });

  it.each([
    ["/?q=zzz", "Initech was added to Saved, but the search hides it."],
    [
      "/?status=offer&q=zzz",
      "Initech was added to Saved, which this filter hides. The search hides it too.",
    ],
    ["/?status=offer&q=init", "Initech was added to Saved, which this filter hides."],
    ["/?q=init", ""],
  ])("at %s says where a new card went", async (url, text) => {
    visit(url);
    render(<BoardLoader />);
    await screen.findByRole("button", { name: "Add your first card" });
    await add("Initech");
    expect(notice().textContent).toBe(text);
  });

  it("drops the notice when the search changes", async () => {
    visit("/?q=zzz");
    render(<BoardLoader />);
    await screen.findByRole("button", { name: "Add your first card" });
    await add("Initech");
    search("zz");
    expect(notice()).toBeEmptyDOMElement();
  });

  it("keeps focus when a moved card comes back into the results", async () => {
    await seed("1", "Acme", "Engineer");
    render(<BoardLoader />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Move Acme, Engineer to" }),
    );
    click("Offer");
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Move Acme, Engineer to" }),
      ).toHaveFocus(),
    );

    box().focus();
    search("zzz");
    search("");
    expect(screen.getByText("Acme")).toBeInTheDocument();
    expect(box()).toHaveFocus();
  });

  const editCard = async (label: string, value: string) => {
    const edit = await screen.findByRole("button", {
      name: "Edit Acme, Engineer",
    });
    edit.focus();
    fireEvent.click(edit);
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
    click("Save");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  };

  it("explains an edit that hides the card, and focuses Add card", async () => {
    await seed("1", "Acme", "Engineer");
    visit("/?q=acme");
    render(<BoardLoader />);
    await editCard("Company", "Initech");
    expect(notice().textContent).toBe(
      "Changes to Initech were saved, but the search hides it.",
    );
    expect(screen.getByRole("button", { name: "Add card" })).toHaveFocus();
  });

  it("explains an edit by where the card is now, after a move elsewhere", async () => {
    await seed("1", "Acme", "Engineer");
    visit("/?status=saved&q=acme");
    render(<BoardLoader />);
    const edit = await screen.findByRole("button", {
      name: "Edit Acme, Engineer",
    });
    fireEvent.click(edit);
    // Another browser moves the card before this board checks for changes.
    await harness.database.store.moveCard("1", "Offer", "Saved");
    fireEvent.change(screen.getByLabelText("Role"), {
      target: { value: "Lead" },
    });
    click("Save");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(notice().textContent).toBe(
      "Changes to Acme were saved. It is in Offer, which this filter hides.",
    );
    expect(screen.queryByText("Acme")).toBeNull();
  });

  it("says nothing when the edited card still matches", async () => {
    await seed("1", "Acme", "Engineer");
    visit("/?q=acme");
    render(<BoardLoader />);
    await editCard("Role", "Lead");
    expect(notice()).toBeEmptyDOMElement();
    expect(
      screen.getByRole("button", { name: "Edit Acme, Lead" }),
    ).toHaveFocus();
  });
});
