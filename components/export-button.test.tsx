import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardLoader } from "@/components/board-loader";
import { toCsv } from "@/lib/csv";
import { getCardStore } from "@/lib/storage";
import { withTestCardStore } from "@/test/card-store-harness";

withTestCardStore();

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("CSV export", () => {
  it("is disabled while there are no cards", () => {
    render(<BoardLoader />);
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
  });

  it("downloads every card as a CSV file", async () => {
    await getCardStore().addCard({
      id: "1",
      company: "Acmé",
      role: "Engineer",
      link: "",
      notes: "",
      status: "Rejected",
    });
    let blob: Blob | undefined;
    const revoke = vi.fn();
    vi.stubGlobal(
      "URL",
      Object.assign(class extends URL {}, {
        createObjectURL: (value: Blob) => {
          blob = value;
          return "blob:cards";
        },
        revokeObjectURL: revoke,
      }),
    );
    let name = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      function (this: HTMLAnchorElement) {
        name = this.download;
      },
    );
    render(<BoardLoader />);
    await screen.findByText("Acmé");

    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));

    expect(name).toBe("job-cards.csv");
    // The byte order mark tells Excel the file is UTF-8.
    const bytes = new Uint8Array(await blob!.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(await blob!.text()).toContain("Acmé,Engineer,Rejected,,");
    // Exactly the CSV after one byte order mark.
    const saved = await getCardStore().readBoard();
    expect([...bytes.slice(3)]).toEqual([
      ...new TextEncoder().encode(toCsv(saved.cards)),
    ]);
    expect(blob!.type).toBe("text/csv;charset=utf-8");
    await vi.waitFor(() => expect(revoke).toHaveBeenCalledWith("blob:cards"));
  });
});
