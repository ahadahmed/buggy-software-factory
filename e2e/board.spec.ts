import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { toCsv } from "../lib/csv";
import type { Card } from "../lib/storage/types";
import { localSql, resetLocalDatabase } from "./database";

// Locally (no BASE_URL) the app runs on its own database file, which every
// test empties first. On a deployment the database is shared and kept between
// runs, so tests there only use cards with names of their own, delete them
// afterwards, and leave out anything that replaces the whole board.
const remote = Boolean(process.env.BASE_URL);
const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const bypass = secret
  ? { "x-vercel-protection-bypass": secret }
  : ({} as Record<string, string>);

// Never write to production. The deployment says which database it uses;
// anything but the preview database (or, locally, the local file) stops the run.
test.beforeAll(async ({ playwright }, testInfo) => {
  const api: APIRequestContext = await playwright.request.newContext({
    baseURL: testInfo.project.use.baseURL,
    extraHTTPHeaders: bypass,
  });
  try {
    const response = await api.get("/api/database", { maxRedirects: 0 });
    expect(response.status(), "the deployment did not say which database it uses").toBe(200);
    const { database } = await response.json();
    expect(database, "refusing to run against this database").toBe(
      remote ? "preview" : "local",
    );
  } finally {
    await api.dispose();
  }
});

const column = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

// A name no other test or run uses.
let tag: string;
const named = (base: string) => `${base} ${tag}`;

async function addCard(page: Page, company: string, role: string) {
  await page.getByRole("button", { name: "Add card", exact: true }).click();
  await page.getByLabel("Company").fill(company);
  await page.getByLabel("Role").fill(role);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
}

const loaded = (page: Page) =>
  expect(page.getByTestId("board")).toHaveAttribute("aria-busy", "false");

let errors: string[];

function watch(page: Page) {
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
}

// Trade the secret for a cookie with one request to the deployment. Setting
// it as a header on the page would also send it to other origins.
async function passProtection(context: BrowserContext) {
  if (!remote) return;
  const response = await context.request.get("/", {
    headers: { ...bypass, "x-vercel-set-bypass-cookie": "true" },
    maxRedirects: 0,
  });
  expect(response.status(), "bypass secret was refused").toBeLessThan(400);
}

// Another browser: its own storage, and the cookie that passes protection.
async function otherBrowser(page: Page) {
  const context = await page
    .context()
    .browser()!
    .newContext({
      baseURL: test.info().project.use.baseURL,
      storageState: { cookies: await page.context().cookies(), origins: [] },
    });
  const other = await context.newPage();
  watch(other);
  return { context, other };
}

test.beforeEach(async ({ page, context }) => {
  tag = randomUUID().slice(0, 8);
  if (!remote) await resetLocalDatabase();
  await passProtection(context);
  errors = [];
  watch(page);
  await page.goto("/");
  await loaded(page);
});

test.afterEach(async ({ page }) => {
  // Leave the shared database as it was: delete this test's cards.
  if (remote) {
    await page.goto("/");
    await loaded(page);
    const mine = page.getByRole("button", { name: new RegExp(`^Delete .*${tag}`) });
    for (let i = 0; i < 20 && (await mine.count()) > 0; i++) {
      await mine.first().click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Delete" })
        .click();
      await expect(page.getByRole("alertdialog")).toBeHidden();
    }
    await expect(mine).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test("rejects an invalid card with messages", async ({ page }) => {
  await page.getByRole("button", { name: "Add card", exact: true }).click();
  await page.getByLabel("Posting link").fill("nope");
  await page.getByRole("button", { name: "Save" }).click();

  await expect(page.getByText("Company is required")).toBeVisible();
  await expect(page.getByText("Role is required")).toBeVisible();
  await expect(page.getByText("Enter a valid http or https URL")).toBeVisible();
});

test("adds, edits and deletes a card across reloads", async ({ page }) => {
  const acme = named("Acme");
  await addCard(page, acme, "Engineer");
  await page.reload();
  await expect(column(page, "Saved").getByText(acme)).toBeVisible();

  await page.getByRole("button", { name: `Edit ${acme}, Engineer` }).click();
  await page.getByLabel("Role").fill("Lead");
  await page.getByRole("button", { name: "Save" }).click();
  await page.reload();
  await expect(column(page, "Saved").getByText("Lead")).toBeVisible();

  await page.getByRole("button", { name: `Delete ${acme}, Lead` }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page.getByText(acme, { exact: true })).toBeHidden();
  await page.reload();
  await loaded(page);
  await expect(page.getByText(acme, { exact: true })).toBeHidden();
});

test("moves a card with the menu", async ({ page }) => {
  const acme = named("Acme");
  await addCard(page, acme, "Engineer");
  await page.getByRole("button", { name: `Move ${acme}, Engineer to` }).click();
  await page.getByRole("button", { name: "Interview", exact: true }).click();
  await expect(column(page, "Interview").getByText(acme)).toBeVisible();
  await page.reload();
  await expect(column(page, "Interview").getByText(acme)).toBeVisible();
});

test("moves a card by dragging", async ({ page }) => {
  const acme = named("Acme");
  await page.setViewportSize({ width: 1600, height: 900 });
  await addCard(page, acme, "Engineer");
  const handle = page.getByRole("button", { name: `Drag ${acme}, Engineer` });
  const from = (await handle.boundingBox())!;
  const to = (await column(page, "Offer").boundingBox())!;

  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 40, { steps: 10 });
  await page.mouse.up();

  await expect(column(page, "Offer").getByText(acme)).toBeVisible();
  await page.reload();
  await expect(column(page, "Offer").getByText(acme)).toBeVisible();
});

// The statuses in the open edit dialog's history, oldest first.
const historyOf = (page: Page) =>
  page
    .getByRole("dialog", { name: "Edit card" })
    .getByRole("list", { name: "Status history" })
    .locator("[data-status]");

async function dragTo(page: Page, name: string, status: string) {
  const handle = page.getByRole("button", { name: `Drag ${name}` });
  const from = (await handle.boundingBox())!;
  const to = (await column(page, status).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 40, { steps: 10 });
  await page.mouse.up();
  // dnd-kit stops every click for 50ms after a drag ends. A local server
  // answers sooner than that, so wait until a click gets through again.
  await page.waitForFunction(() => {
    let through = false;
    const see = () => (through = true);
    window.addEventListener("click", see);
    document.body.click();
    window.removeEventListener("click", see);
    return through;
  });
}

test("shows a card as moving, and starts no drag, until its move is answered", async ({
  page,
}) => {
  const acme = named("Acme");
  const name = `${acme}, Engineer`;
  await addCard(page, acme, "Engineer");
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let moves = 0;
  // Holds the server action that sends the move; reads go through.
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() === "POST" && request.postData()?.includes('"Applied"')) {
      moves++;
      await held;
    }
    await route.fallback();
  });
  const toggle = page.getByRole("button", { name: `Move ${name} to` });
  await toggle.click();
  await page.getByRole("button", { name: "Applied", exact: true }).click();

  await expect(page.getByText("Moving…", { exact: true })).toBeVisible();
  await expect(toggle).toHaveAccessibleDescription("Moving…");
  await expect(page.getByRole("status", { name: "Move progress" })).toContainText(
    `Moving ${name}`,
  );
  const handle = page.getByRole("button", { name: `Drag ${name}` });
  await expect(handle).toHaveAttribute("aria-disabled", "true");
  // A drag does not pick the card up.
  const item = page.getByRole("listitem").filter({ has: handle });
  const from = (await handle.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 300, from.y + 40, { steps: 10 });
  await expect(item).toHaveCSS("transform", "none", { timeout: 0 });
  expect(await item.getAttribute("style")).toBeNull();
  await page.mouse.up();
  release();

  await expect(column(page, "Applied").getByText(acme)).toBeVisible();
  await expect(page.getByText("Moving…", { exact: true })).toBeHidden();
  await expect(handle).toHaveAttribute("aria-disabled", "false");
  expect(moves).toBe(1);
  expect(errors).toEqual([]);
});

test("keeps each card's status history, moved by menu and by drag", async ({
  page,
}) => {
  const acme = named("Acme");
  await page.setViewportSize({ width: 1600, height: 900 });
  await addCard(page, acme, "Engineer");
  await page.getByRole("button", { name: `Move ${acme}, Engineer to` }).click();
  await page.getByRole("button", { name: "Applied", exact: true }).click();
  await expect(column(page, "Applied").getByText(acme)).toBeVisible();
  await dragTo(page, `${acme}, Engineer`, "Interview");
  await expect(column(page, "Interview").getByText(acme)).toBeVisible();

  const edit = page.getByRole("button", { name: `Edit ${acme}, Engineer` });
  await edit.click();
  const statuses = ["Saved", "Applied", "Interview"];
  await expect(historyOf(page)).toHaveText(statuses);
  // Keyboard users reach the list between the fields and the buttons. (Tab
  // from the date field would step through its own parts first.)
  const cancel = page.getByRole("button", { name: "Cancel" });
  await cancel.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(
    page.getByRole("list", { name: "Status history" }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(edit).toBeFocused();

  await page.reload();
  await page.getByRole("button", { name: `Edit ${acme}, Engineer` }).click();
  await expect(historyOf(page)).toHaveText(statuses);
  await expect(
    page.getByRole("dialog").locator("time").first(),
  ).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}T/);
});

test("filters by status and keeps the filter in the URL", async ({
  page,
}) => {
  const acme = named("Acme");
  await addCard(page, acme, "Engineer");
  await page.getByLabel("Show").selectOption("offer");
  await expect(page).toHaveURL(/\?status=offer$/);
  await expect(column(page, "Saved")).toBeHidden();
  await expect(page.getByText(acme, { exact: true })).toBeHidden();

  await page.reload();
  await expect(column(page, "Offer")).toBeVisible();
  await expect(column(page, "Saved")).toBeHidden();

  await page.goBack();
  await expect(column(page, "Saved").getByText(acme)).toBeVisible();
});

test("searches by company or role without adding history", async ({
  page,
}) => {
  const acme = named("Acme");
  const globex = named("Globex");
  await addCard(page, acme, "Engineer");
  await addCard(page, globex, "Designer");
  await page.getByLabel("Show").selectOption("active");
  const entries = await page.evaluate(() => window.history.length);

  // Other cards on a shared board may match too; only these two are checked.
  const search = page.getByRole("searchbox", { name: "Search" });
  await search.pressSequentially("DESIGN");
  await expect(search).toHaveValue("DESIGN");
  await expect(page).toHaveURL(/\?status=active&q=DESIGN$/);
  await expect(page.getByText(acme, { exact: true })).toBeHidden();
  await expect(page.getByText(globex, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.history.length)).toBe(entries);

  // Typing in the middle keeps the caret where it was.
  await search.press("ArrowLeft");
  await search.press("ArrowLeft");
  await search.pressSequentially("xy");
  await expect(search).toHaveValue("DESIxyGN");
  await search.press("Backspace");
  await search.press("Backspace");

  await page.reload();
  await expect(search).toHaveValue("DESIGN");
  await expect(page.getByLabel("Show")).toHaveValue("active");
  await expect(page.getByText(globex, { exact: true })).toBeVisible();
  await expect(page.getByText(acme, { exact: true })).toBeHidden();

  await page.goBack();
  await expect(page).toHaveURL("/");
  await expect(search).toHaveValue("");
  await expect(page.getByText(acme, { exact: true })).toBeVisible();
});

// The stats header as label and value pairs, such as { Total: "2" }.
const readStats = (page: Page) =>
  page
    .getByRole("group", { name: "Card statistics" })
    .locator("dt")
    .evaluateAll((terms) =>
      Object.fromEntries(
        terms.map((term) => [
          term.textContent ?? "",
          term.nextElementSibling?.textContent ?? "",
        ]),
      ),
    );

test("summarises all cards in the stats header", async ({ page }) => {
  const stats = page.getByRole("group", { name: "Card statistics" });
  await expect(stats).toBeVisible();
  // A shared board may already hold cards, so count from what it shows now.
  const before = await readStats(page);
  if (!remote) {
    expect(before).toMatchObject({
      Total: "0",
      "Application rate": "Not available",
    });
  }
  const count = (label: string) => Number(before[label]);
  const applied =
    count("Applied") + count("Interview") + count("Offer") + count("Rejected");

  const acme = named("Acme");
  const globex = named("Globex");
  await addCard(page, acme, "Engineer");
  await addCard(page, globex, "Designer");
  await page
    .getByRole("button", { name: `Move ${globex}, Designer to` })
    .click();
  await page.getByRole("button", { name: "Offer", exact: true }).click();
  await expect(column(page, "Offer").getByText(globex)).toBeVisible();
  const after = {
    Saved: String(count("Saved") + 1),
    Offer: String(count("Offer") + 1),
    Total: String(count("Total") + 2),
  };
  await expect.poll(() => readStats(page)).toMatchObject(after);
  await expect(stats).toContainText(
    remote
      ? `(${applied + 1} of ${count("Total") + 2})`
      : "Application rate50% (1 of 2)",
  );

  // The filter hides cards from the board, not from the counts.
  await page.getByLabel("Show").selectOption("offer");
  await expect(column(page, "Saved")).toBeHidden();
  expect(await readStats(page)).toMatchObject(after);
});

test("exports the cards as a CSV file", async ({ page }) => {
  const company = named('Acme, "Inc"');
  await addCard(page, company, "Engineer");
  // The export holds every card, including ones the filter hides.
  await page.getByLabel("Show").selectOption("offer");
  await expect(column(page, "Saved")).toBeHidden();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("job-cards.csv");
  const csv = await readFile(await download.path(), "utf8");
  const header = "﻿Company,Role,Status,Link,Notes,Follow-up date\r\n";
  const line = `"${company.replaceAll('"', '""')}",Engineer,Saved,,,\r\n`;
  if (remote) {
    expect(csv.startsWith(header)).toBe(true);
    expect(csv).toContain(line);
  } else {
    expect(csv).toBe(header + line);
  }
});

test("marks a card overdue after its follow-up date", async ({ page }) => {
  const acme = named("Acme");
  await page.getByRole("button", { name: "Add card", exact: true }).click();
  await page.getByLabel("Company").fill(acme);
  await page.getByLabel("Role").fill("Engineer");
  await page.getByLabel("Follow-up date").fill("2000-01-01");
  await page.getByRole("button", { name: "Save" }).click();
  await page.reload();
  const item = page.getByRole("listitem").filter({ hasText: acme });
  await expect(item.getByText("Overdue")).toBeVisible();

  await page.getByRole("button", { name: `Move ${acme}, Engineer to` }).click();
  await page.getByRole("button", { name: "Offer", exact: true }).click();
  await expect(column(page, "Offer").getByText(acme)).toBeVisible();
  await expect(item.getByText("Overdue")).toBeHidden();
});

test("rejects a half-typed follow-up date", async ({ page }) => {
  await page.getByRole("button", { name: "Add card", exact: true }).click();
  await page.getByLabel("Company").fill(named("Acme"));
  await page.getByLabel("Role").fill("Engineer");
  await page.getByLabel("Follow-up date").pressSequentially("02");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Enter a valid date")).toBeVisible();
});

test("follows changes made in another browser", async ({ page }) => {
  const acme = named("Acme");
  await addCard(page, acme, "Engineer");
  const { context, other } = await otherBrowser(page);
  await other.goto("/");
  await expect(column(other, "Saved").getByText(acme)).toBeVisible();

  // The board checks for changes every few seconds while it is shown.
  const soon = { timeout: 15_000 };
  await page.getByRole("button", { name: `Edit ${acme}, Engineer` }).click();
  await other.getByRole("button", { name: `Move ${acme}, Engineer to` }).click();
  await other.getByRole("button", { name: "Offer", exact: true }).click();
  await expect(column(page, "Offer").getByText(acme)).toBeVisible(soon);

  // The open edit still saves: it changes only the role.
  await page.getByLabel("Role").fill("Lead");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(column(other, "Offer").getByText("Lead")).toBeVisible(soon);
  await expect(
    page.getByRole("button", { name: `Edit ${acme}, Lead` }),
  ).toBeFocused();

  await other.getByRole("button", { name: `Delete ${acme}, Lead` }).click();
  await other
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page.getByText(acme, { exact: true })).toBeHidden(soon);
  await context.close();
});

for (const width of [375, 1280]) {
  test(`has no horizontal page overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await addCard(page, named("Acme"), "Engineer");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

async function chooseBackup(page: Page, name: string, buffer: Buffer) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Restore backup" }).click(),
  ]);
  await chooser.setFiles({ name, mimeType: "application/json", buffer });
}

test("changes nothing when the backup file is invalid", async ({ page }) => {
  const acme = named("Acme");
  await addCard(page, acme, "Engineer");

  await chooseBackup(page, "broken.json", Buffer.from('{"version":2,"cards":['));
  // Next.js adds an empty route announcer with the alert role, so match text.
  await expect(
    page.getByRole("alert").filter({ hasText: "Could not restore broken.json." }),
  ).toBeVisible();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await page.reload();
  await expect(column(page, "Saved").getByText(acme)).toBeVisible();
});

async function chooseCsv(page: Page, name: string, text: string) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Import CSV" }).click(),
  ]);
  await chooser.setFiles({ name, mimeType: "text/csv", buffer: Buffer.from(text) });
}

// A card as a CSV row, with names of this test's own.
const csvCard = (company: string, fields: Partial<Card> = {}): Card => ({
  id: "",
  company,
  role: "Engineer",
  link: "",
  notes: "",
  status: "Saved",
  ...fields,
});

test("adds the cards of a CSV file after confirmation", async ({ page }) => {
  const acme = named("Acme");
  const formula = named("=Globex");
  const initech = named("Initech");
  const notes = 'one, "two"\n=three';
  await addCard(page, acme, "Engineer");
  const file = toCsv([
    csvCard(acme),
    csvCard(formula, { status: "Offer", notes }),
    csvCard(initech, { status: "Rejected" }),
  ]);
  await page.getByLabel("Show").selectOption("offer");

  await chooseCsv(page, "jobs.csv", `\uFEFF${file}`);
  const confirm = page.getByRole("alertdialog", { name: "Import CSV?" });
  await expect(confirm).toContainText("jobs.csv has 3 cards.");
  await expect(confirm).toContainText(
    "1 of them has the same company and role as a card already on the board.",
  );
  await confirm.getByRole("button", { name: "Cancel" }).click();
  const trigger = page.getByRole("button", { name: "Import CSV" });
  await expect(trigger).toBeFocused();
  await expect(page.getByText(formula)).toBeHidden();

  await chooseCsv(page, "jobs.csv", file);
  await confirm.getByRole("button", { name: "Add 3 cards" }).dblclick();
  await expect(confirm).toBeHidden();
  await expect(page.getByRole("status", { name: "CSV import notice" })).toHaveText(
    "Added 3 cards from jobs.csv.",
  );
  await expect(page.getByRole("status", { name: "Filter notice" })).toHaveText(
    "2 of the 3 imported cards are hidden by the filter.",
  );
  await expect(trigger).toBeFocused();

  await page.getByLabel("Show").selectOption("all");
  await page.reload();
  await expect(column(page, "Saved").getByText(acme)).toHaveCount(2);
  await expect(column(page, "Rejected").getByText(initech)).toHaveCount(1);
  await expect(column(page, "Offer").getByText(formula)).toHaveCount(1);
  await page.getByRole("button", { name: `Edit ${formula}, Engineer` }).click();
  await expect(page.getByLabel("Company")).toHaveValue(formula);
  await expect(page.getByLabel("Notes")).toHaveValue(notes);
});

test("adds nothing from a CSV file with a wrong row", async ({ page }) => {
  const acme = named("Acme");
  const file = toCsv([csvCard(acme), csvCard(named("Globex"), { role: "" })]);
  await chooseCsv(page, "bad.csv", file);
  await expect(
    page.getByRole("alert").filter({
      hasText:
        "Could not import bad.csv. Row 3, column Role: Role is required. Nothing was changed.",
    }),
  ).toBeVisible();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await page.reload();
  await loaded(page);
  await expect(page.getByText(acme)).toBeHidden();
});

test("blocks the page while a CSV file is checked", async ({ page }) => {
  // Hold back the server action that checks the file.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/*", async (route) => {
    if (!route.request().headers()["next-action"]) return route.fallback();
    await held;
    await route.continue();
  });

  await chooseCsv(page, "jobs.csv", toCsv([csvCard(named("Acme"))]));
  const checking = page.getByRole("alertdialog", { name: "Import CSV?" });
  await expect(checking).toContainText("Checking jobs.csv…");
  await expect(checking.getByRole("button", { name: "Cancel" })).toBeFocused();
  // The overlay takes the pointer, and Tab stays in the dialog.
  const add = page.getByRole("button", { name: "Add card", exact: true });
  await expect(add.click({ trial: true, timeout: 1_000 })).rejects.toThrow();
  await page.keyboard.press("Tab");
  await expect(checking.getByRole("button", { name: "Cancel" })).toBeFocused();

  await checking.getByRole("button", { name: "Cancel" }).click();
  const answered = page.waitForResponse(
    (response) => !!response.request().headers()["next-action"],
  );
  release();
  await answered;
  await expect(checking).toBeHidden();
  await expect(page.getByText(named("Acme"))).toBeHidden();
  await add.click();
  await expect(page.getByLabel("Company")).toBeFocused();
});

test("asks again when a matching card appears before a CSV import", async ({
  page,
}) => {
  const acme = named("Acme");
  await chooseCsv(page, "jobs.csv", toCsv([csvCard(acme)]));
  const confirm = page.getByRole("alertdialog", { name: "Import CSV?" });
  await expect(confirm).toContainText("jobs.csv has 1 card.");

  const { context, other } = await otherBrowser(page);
  await other.goto("/");
  await loaded(other);
  await addCard(other, acme, "Engineer");
  await context.close();

  await confirm.getByRole("button", { name: "Add 1 card" }).click();
  await expect(confirm.getByRole("alert")).toContainText(
    "changed after it was checked. Nothing was added.",
  );
  await expect(confirm).toContainText("1 of them has the same company and role");
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirm.getByRole("button", { name: "Add 1 card" }).click();
  await expect(confirm).toBeHidden();
  await page.reload();
  await expect(column(page, "Saved").getByText(acme)).toHaveCount(2);
});

// These replace the whole board or need direct access to the database, so
// they run only on the local database, never on a shared one.
test.describe("on the local database only", () => {
  test.skip(remote, "replaces the whole shared board");

  test("restores a backup to the same cards", async ({ page }) => {
    await addCard(page, "Acme", "Engineer");
    await addCard(page, "Globex", "Designer");
    await page.getByRole("button", { name: "Move Globex, Designer to" }).click();
    await page.getByRole("button", { name: "Offer", exact: true }).click();
    await expect(column(page, "Offer").getByText("Globex")).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download backup" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^job-cards-backup-.+\.json$/);
    const backup = await readFile(await download.path());

    await resetLocalDatabase();
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Add your first card" }),
    ).toBeVisible();

    await chooseBackup(page, "backup.json", backup);
    const dialog = page.getByRole("alertdialog", { name: "Restore backup?" });
    await expect(dialog).toContainText("backup.json has 2 cards.");
    await dialog.getByRole("button", { name: "Restore" }).click();

    await expect(column(page, "Saved").getByText("Acme")).toBeVisible();
    await expect(column(page, "Offer").getByText("Globex")).toBeVisible();
    await page.reload();
    await expect(column(page, "Offer").getByText("Globex")).toBeVisible();
    await page.getByRole("button", { name: "Edit Globex, Designer" }).click();
    await expect(historyOf(page)).toHaveText(["Saved", "Offer"]);
  });

  // Close to the largest file accepted, to check that the real server takes a
  // request of that size (experimental.serverActions.bodySizeLimit).
  test("restores a backup close to the largest accepted", async ({ page }) => {
    const notes = "x".repeat(19_000);
    const cards = Array.from({ length: 103 }, (_, i) => ({
      id: `c${i}`,
      company: `Company ${i}`,
      role: "Engineer",
      link: "",
      notes,
      status: "Saved",
      history: [{ status: "Saved", at: "2026-12-01T09:00:00.000Z" }],
    }));
    const text = JSON.stringify({ app: "job-tracker", version: 3, cards }, null, 2);
    const sent = Buffer.byteLength(JSON.stringify(text));
    expect(sent).toBeGreaterThan(1_900_000);
    expect(sent).toBeLessThan(2_000_000);

    await chooseBackup(page, "large.json", Buffer.from(text));
    const dialog = page.getByRole("alertdialog", { name: "Restore backup?" });
    await expect(dialog).toContainText("large.json has 103 cards.");
    await dialog.getByRole("button", { name: "Restore" }).click();
    await expect(dialog).toBeHidden();
    await expect(column(page, "Saved").getByRole("listitem")).toHaveCount(103);
  });

  test("shows no history for a card saved before it, until it moves", async ({
    page,
  }) => {
    // As the card table held it before the history column was added.
    await localSql(
      "INSERT INTO cards (id, company, role, link, notes, status, follow_up_date, position) VALUES ('old', 'Acme', 'Engineer', '', '', 'Saved', NULL, 1)",
    );
    await page.reload();
    await page.getByRole("button", { name: "Edit Acme, Engineer" }).click();
    await expect(
      page.getByText("No status changes recorded for this card yet."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: "Move Acme, Engineer to" }).click();
    await page.getByRole("button", { name: "Offer", exact: true }).click();
    await expect(column(page, "Offer").getByText("Acme")).toBeVisible();
    await page.getByRole("button", { name: "Edit Acme, Engineer" }).click();
    await expect(historyOf(page)).toHaveText(["Offer"]);
  });

  test("downloads unreadable data and starts an empty board", async ({
    page,
  }) => {
    await addCard(page, "Acme", "Engineer");
    await localSql("UPDATE meta SET data_version = 'x'");
    await page.reload();
    await expect(
      page.getByRole("alert").filter({ hasText: "could not be read" }),
    ).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download backup" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^job-cards-raw-.+\.txt$/);
    const raw = JSON.parse(await readFile(await download.path(), "utf8"));
    expect(raw.cards).toEqual([expect.objectContaining({ company: "Acme" })]);

    await page.getByRole("button", { name: "Start an empty board" }).click();
    await page
      .getByRole("alertdialog", { name: "Start an empty board?" })
      .getByRole("button", { name: "Start over" })
      .click();
    await expect(
      page.getByRole("button", { name: "Add your first card" }),
    ).toBeVisible();
    await addCard(page, "Globex", "Engineer");
    await page.reload();
    await expect(column(page, "Saved").getByText("Globex")).toBeVisible();
  });

  async function exportCsv(page: Page) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export CSV" }).click(),
    ]);
    return readFile(await download.path(), "utf8");
  }

  async function importCsv(page: Page, text: string, add: string) {
    await chooseCsv(page, "job-cards.csv", text);
    const confirm = page.getByRole("alertdialog", { name: "Import CSV?" });
    await confirm.getByRole("button", { name: add }).click();
    await expect(confirm).toBeHidden();
  }

  test("imports its own CSV export into an empty board", async ({ page }) => {
    await addCard(page, '=Acme, "Inc"', "-Engineer");
    await page.getByRole("button", { name: "Add card", exact: true }).click();
    await page.getByLabel("Company").fill("@Globex");
    await page.getByLabel("Role").fill("+Designer");
    await page.getByLabel("Posting link").fill("https://example.com/a,b");
    await page.getByLabel("Notes").fill('\tone, "two"\nthree');
    await page.getByLabel("Follow-up date").fill("2026-06-14");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.getByRole("button", { name: "Move @Globex, +Designer to" }).click();
    await page.getByRole("button", { name: "Offer", exact: true }).click();
    await expect(column(page, "Offer").getByText("@Globex")).toBeVisible();
    const exported = await exportCsv(page);

    await resetLocalDatabase();
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Add your first card" }),
    ).toBeVisible();
    await importCsv(page, exported, "Add 2 cards");
    await expect(column(page, "Offer").getByText("@Globex")).toBeVisible();
    expect(await exportCsv(page)).toBe(exported);
  });

  test("focuses the message when the cards stop loading under an import", async ({
    page,
  }) => {
    await chooseCsv(page, "jobs.csv", toCsv([csvCard("Acme")]));
    const confirm = page.getByRole("alertdialog", { name: "Import CSV?" });
    await expect(confirm).toContainText("jobs.csv has 1 card.");
    await localSql("UPDATE meta SET data_version = 'x'");
    // The board notices on its next check.
    const message = page
      .getByRole("alert")
      .filter({ hasText: "The saved cards could not be read." });
    await expect(message).toBeVisible({ timeout: 15_000 });
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(message).toBeFocused();
  });

  // Close to the largest file accepted, to check that the real server takes a
  // request of that size.
  test("imports a long CSV file", async ({ page }) => {
    const long = toCsv(
      Array.from({ length: 100 }, (_, i) =>
        csvCard(`Company ${i}`, { notes: 'say "x"\n'.repeat(590) }),
      ),
    );
    const sent = Buffer.byteLength(JSON.stringify(long));
    expect(sent).toBeGreaterThan(850_000);
    expect(sent).toBeLessThan(900_000);
    await importCsv(page, long, "Add 100 cards");
    await expect(column(page, "Saved").getByRole("listitem")).toHaveCount(100);
  });

  test("imports this browser's earlier cards once, and keeps them", async ({
    page,
  }) => {
    const earlier = JSON.stringify({
      version: 2,
      cards: [
        { id: "a", company: "Acme", role: "Engineer", link: "", notes: "", status: "Applied" },
      ],
    });
    await page.evaluate(
      (text) => window.localStorage.setItem("job-tracker:cards", text),
      earlier,
    );
    await page.reload();
    await page
      .getByRole("button", { name: "Import 1 card from this browser" })
      .click();
    await expect(column(page, "Applied").getByText("Acme")).toBeVisible();

    await page.reload();
    await expect(column(page, "Applied").getByText("Acme")).toBeVisible();
    await expect(
      page.getByRole("button", { name: /from this browser$/ }),
    ).toBeHidden();
    expect(
      await page.evaluate(() => window.localStorage.getItem("job-tracker:cards")),
    ).toBe(earlier);
  });
});
