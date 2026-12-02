import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Board, groupByStatus } from "@/components/board";
import { STATUSES, type Card } from "@/lib/storage";

const card = (overrides: Partial<Card>): Card => ({
  id: "1",
  company: "Acme",
  role: "Engineer",
  link: "",
  notes: "",
  status: "Saved",
  ...overrides,
});

describe("groupByStatus", () => {
  it("returns every column, even when there are no cards", () => {
    const groups = groupByStatus([]);
    expect(Object.keys(groups)).toEqual([...STATUSES]);
    for (const status of STATUSES) {
      expect(groups[status]).toEqual([]);
    }
  });

  it("puts each card in its status column, keeping input order", () => {
    const a = card({ id: "a", status: "Applied" });
    const b = card({ id: "b", status: "Applied" });
    const c = card({ id: "c", status: "Offer" });
    const groups = groupByStatus([a, c, b]);
    expect(groups.Applied).toEqual([a, b]);
    expect(groups.Offer).toEqual([c]);
  });
});

describe("Board", () => {
  it("renders the five columns in order", () => {
    render(<Board cards={[]} />);
    const headings = screen
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    expect(headings).toEqual([
      "Saved0",
      "Applied0",
      "Interview0",
      "Offer0",
      "Rejected0",
    ]);
  });

  it("shows each card under its column with the column count", () => {
    render(
      <Board
        cards={[
          card({ id: "1", company: "Acme", role: "Engineer", status: "Interview" }),
          card({ id: "2", company: "Globex", role: "Analyst", status: "Interview" }),
          card({ id: "3", company: "Initech", role: "Lead", status: "Rejected" }),
        ]}
      />,
    );

    const interview = screen.getByRole("region", { name: "Interview" });
    expect(within(interview).getByText("2")).toBeInTheDocument();
    expect(within(interview).getByText("Acme")).toBeInTheDocument();
    expect(within(interview).getByText("Globex")).toBeInTheDocument();
    expect(within(interview).queryByText("Initech")).not.toBeInTheDocument();

    const rejected = screen.getByRole("region", { name: "Rejected" });
    expect(within(rejected).getByText("Initech")).toBeInTheDocument();
  });
});
