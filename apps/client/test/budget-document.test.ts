import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { type DebtStatement, DebtStatementSchema } from "@foyer/shared/gen/foyer/debt/v1/debt_pb";
import {
  BudgetKind,
  type Item,
  ItemKind,
  ItemSchema,
} from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type ListLine, ListLineSchema } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import { describe, expect, it } from "vitest";
import {
  type BudgetSection,
  budgetDocument,
  budgetRules,
  itemLineRules,
  itemLines,
  positionAfter,
  writeBudgetSection,
  writeItemLines,
} from "../src/budget/budget-document";
import type { Line } from "../src/text/lines";

const space = "budget";

function bill(id: string, position: string, more: MessageInitShape<typeof ItemSchema> = {}): Item {
  return create(ItemSchema, {
    id,
    kind: ItemKind.BUDGET,
    spaceId: space,
    title: id,
    position,
    budgetKind: BudgetKind.EXPENSE,
    amount: 1000n,
    repeat: "FREQ=MONTHLY",
    date: "2026-12-01",
    ...more,
  });
}

function statement(itemId: string, on: string, balance: bigint, rate?: number): DebtStatement {
  return create(DebtStatementSchema, {
    id: `${itemId} ${on}`,
    itemId,
    on,
    balance,
    rate,
    setAt: timestampFromMs(0),
  });
}

function heading(
  id: string,
  position: string,
  markdown: string,
  budgetKind = BudgetKind.EXPENSE,
): ListLine {
  return create(ListLineSchema, {
    id,
    spaceId: space,
    parentId: "",
    position,
    markdown,
    budgetKind,
  });
}

function sectionOf(items: Item[], lines: ListLine[], kind: string): BudgetSection {
  const section = budgetDocument(items, lines).sections.find((each) => each.kind === kind);
  if (!section) throw new Error(`No ${kind} section`);
  return section;
}

const drawn = (lines: readonly Line[]) =>
  lines.map(({ kind, text }) => (kind === "budget" ? text : `${kind}: ${text}`));

describe("budgetDocument", () => {
  it("keeps the items a draft takes out in their places, counting them in no sum", () => {
    const items = [bill("Rent", "a", { amount: 200_000n }), bill("Phone", "b", { amount: 8_500n })];

    const document = budgetDocument(items, [], { takenOut: new Set(["Phone"]) });

    const expenses = document.sections.find(({ kind }) => kind === "expense");
    expect(drawn(expenses?.lines ?? [])).toEqual(["Rent", "Phone"]);
    expect(expenses?.sum).toBe(200_000);
    expect(expenses?.takenOut).toEqual(new Set(["Phone"]));
    expect(expenses?.monthly.get("Phone")).toBe(8_500);
    expect(document.out).toBe(200_000);
  });
  describe("a Debt paid off", () => {
    const loan = bill("Loan", "a", {
      budgetKind: BudgetKind.DEBT,
      amount: 25_000n,
      repeat: "FREQ=MONTHLY;BYMONTHDAY=22",
      date: "2026-12-22",
    });
    const items = [bill("Pay", "a", { budgetKind: BudgetKind.INCOME, amount: 400_000n }), loan];
    const owed = [statement("Loan", "2026-11-01", 40_000n, 0)];
    const debtOf = (document: { sections: readonly BudgetSection[] }) =>
      document.sections.find(({ kind }) => kind === "debt");

    it("counts as nothing, and is marked paid off, in a month after its last payment's", () => {
      const document = budgetDocument(items, [], { on: "2027-01-05", statements: owed });
      expect(debtOf(document)?.sum).toBe(0);
      expect(debtOf(document)?.monthly.get("Loan")).toBe(0);
      expect(debtOf(document)?.paidOff).toEqual(new Set(["Loan"]));
      expect(drawn(debtOf(document)?.lines ?? [])).toEqual(["Loan"]);
      expect(document.out).toBe(0);
    });

    it("still counts in the month of its last payment", () => {
      const document = budgetDocument(items, [], { on: "2026-12-17", statements: owed });
      expect(debtOf(document)?.sum).toBe(25_000);
      expect(debtOf(document)?.paidOff).toEqual(new Set());
      expect(document.out).toBe(25_000);
    });

    it("still counts when it's never paid off, or nothing can be worked out", () => {
      const slow = [statement("Loan", "2026-11-01", 10_000_000n, 19_90)];
      expect(budgetDocument(items, [], { on: "2040-01-05", statements: slow }).out).toBe(25_000);
      expect(budgetDocument(items, [], { on: "2027-01-05", statements: [] }).out).toBe(25_000);
      expect(budgetDocument(items, [], { statements: owed }).out).toBe(25_000);
    });

    it("counts by the statements of the Debt they're for", () => {
      const other = [statement("Car", "2026-11-01", 40_000n, 0)];
      expect(budgetDocument(items, [], { on: "2027-01-05", statements: other }).out).toBe(25_000);
    });
  });

  it("has a section for every kind, in their order, even with nothing in it", () => {
    const { sections } = budgetDocument([], []);
    expect(sections.map(({ kind }) => kind)).toEqual([
      "income",
      "expense",
      "debt",
      "subscription",
      "budget",
    ]);
    expect(sections.every(({ lines, sum }) => lines.length === 0 && sum === 0)).toBe(true);
  });

  it("lists each kind's headings and items in the list's order, under their kind", () => {
    const items = [
      bill("Rent", "c"),
      bill("Phone", "a"),
      bill("Pay", "a", { budgetKind: BudgetKind.INCOME }),
    ];
    const lines = [heading("housing", "b", "## Housing"), heading("kids", "d", "### Kids")];
    const { sections } = budgetDocument(items, lines);
    expect(drawn(sections[0]?.lines ?? [])).toEqual(["Pay"]);
    expect(drawn(sections[1]?.lines ?? [])).toEqual([
      "Phone",
      "heading2: Housing",
      "Rent",
      "heading3: Kids",
    ]);
  });

  it("shows what each item comes to in a month, and sums each kind and what goes out", () => {
    const items = [
      bill("Pay", "a", { budgetKind: BudgetKind.INCOME, amount: 400000n }),
      bill("Rent", "a", { amount: 200000n }),
      bill("Insurance", "b", { amount: 120000n, repeat: "FREQ=YEARLY" }),
      bill("Loan", "a", { budgetKind: BudgetKind.DEBT, amount: 30000n }),
    ];
    const document = budgetDocument(items, []);
    const expenses = document.sections[1];
    expect(expenses?.monthly.get("Rent")).toBe(200000);
    expect(expenses?.monthly.get("Insurance")).toBe(10000);
    expect(expenses?.sum).toBe(210000);
    expect(document.sections[0]?.sum).toBe(400000);
    expect(document.out).toBe(240000);
  });

  it("leaves out lines under an item, which are its document's", () => {
    const under = create(ListLineSchema, {
      id: "note",
      spaceId: space,
      parentId: "Rent",
      position: "a",
      markdown: "Due on the first",
    });
    expect(drawn(sectionOf([bill("Rent", "a")], [under], "expense").lines)).toEqual(["Rent"]);
  });
});

describe("writeBudgetSection", () => {
  const items = [bill("Phone", "a"), bill("Rent", "c")];
  const lines = [heading("housing", "b", "## Housing")];
  const section = sectionOf(items, lines, "expense");

  it("sends nothing when nothing changed", () => {
    expect(writeBudgetSection(section, section.lines)).toEqual({
      edits: [],
      waiting: [],
      losing: [],
    });
  });

  it("renames an item and rewrites a heading as typed", () => {
    const typed = section.lines.map((line) =>
      line.id === "Phone"
        ? { ...line, text: "Phone plan" }
        : line.id === "housing"
          ? { ...line, kind: "heading3" as const, text: "Home" }
          : line,
    );
    expect(writeBudgetSection(section, typed).edits).toEqual([
      { kind: "retitle", itemId: "Phone", title: "Phone plan" },
      { kind: "editLine", lineId: "housing", markdown: "### Home" },
    ]);
  });

  it("keeps an item's name while it's typed empty", () => {
    const typed = section.lines.map((line) =>
      line.id === "Phone" ? { ...line, text: " " } : line,
    );
    expect(writeBudgetSection(section, typed).edits).toEqual([]);
  });

  it("adds a heading typed in the section in its kind, between the lines around it", () => {
    const typed: Line[] = [
      ...section.lines.slice(0, 1),
      { id: "car", kind: "heading2", depth: 0, text: "Car" },
      ...section.lines.slice(1),
    ];
    const [edit, ...rest] = writeBudgetSection(section, typed).edits;
    expect(rest).toEqual([]);
    expect(edit).toMatchObject({
      kind: "addLine",
      lineId: "car",
      parentId: "",
      markdown: "## Car",
      budgetKind: BudgetKind.EXPENSE,
    });
    const position = edit?.kind === "addLine" ? edit.position : "";
    expect(position > "a" && position < "b").toBe(true);
  });

  it("leaves a new heading with nothing typed in it waiting after the line before it", () => {
    const empty: Line = { id: "new", kind: "heading2", depth: 0, text: "" };
    const typed = [...section.lines.slice(0, 1), empty, ...section.lines.slice(1)];
    const write = writeBudgetSection(section, typed);
    expect(write.edits).toEqual([]);
    expect(write.waiting).toEqual([{ line: empty, after: "Phone" }]);
  });

  it("moves a line within its kind, keeping the others where they are", () => {
    const [phone, housing, rent] = section.lines;
    if (!phone || !housing || !rent) throw new Error("Missing lines");
    const [edit, ...rest] = writeBudgetSection(section, [housing, rent, phone]).edits;
    expect(rest).toEqual([]);
    expect(edit).toMatchObject({ kind: "placeItem", itemId: "Phone", parentId: "" });
    expect(edit?.kind === "placeItem" && edit.position > "c").toBe(true);
  });

  it("deletes what's gone, and says which items it loses", () => {
    const write = writeBudgetSection(
      section,
      section.lines.filter(({ id }) => id !== "Rent" && id !== "housing"),
    );
    expect(write.edits).toEqual([
      { kind: "deleteLine", lineId: "housing" },
      { kind: "deleteItem", itemId: "Rent" },
    ]);
    expect(write.losing.map(({ id }) => id)).toEqual(["Rent"]);
  });
});

describe("budgetRules", () => {
  const item: Line = { id: "Rent", kind: "budget", depth: 0, text: "Rent" };
  const title: Line = { id: "housing", kind: "heading2", depth: 0, text: "Housing" };

  it("turns headings into each other but never an item into a heading", () => {
    expect(budgetRules.kinds).toEqual(["heading2", "heading3"]);
    expect(budgetRules.kindsAt?.(item)).toEqual([]);
    expect(budgetRules.kindsAt?.(title)).toBeNull();
  });

  it("makes a heading after any line, and nests nothing", () => {
    expect(budgetRules.after("budget")).toBe("heading2");
    expect(budgetRules.after("heading3")).toBe("heading2");
    expect(budgetRules.deepest("budget")).toBe(0);
    expect(budgetRules.deepest("heading2")).toBe(0);
  });

  it("takes an item's name on one line, as long as a title may be", () => {
    expect(budgetRules.fits(item)).toBe(true);
    expect(budgetRules.fits({ ...item, text: "Rent\nand more" })).toBe(false);
    expect(budgetRules.fits({ ...item, text: "x".repeat(10_000) })).toBe(false);
  });
});

describe("a budget item's description", () => {
  const under = (id: string, position: string, markdown: string, parentId = "Rent"): ListLine =>
    create(ListLineSchema, { id, spaceId: space, parentId, position, markdown });
  const stored = [
    under("why", "b", "Due on the first"),
    under("who", "a", "## Landlord"),
    under("elsewhere", "a", "Not this one", "Card"),
    heading("housing", "a", "## Housing"),
  ];

  it("reads the lines under the item, in their order", () => {
    expect(itemLines("Rent", stored)).toEqual([
      { id: "who", kind: "heading2", depth: 0, text: "Landlord" },
      { id: "why", kind: "paragraph", depth: 0, text: "Due on the first" },
    ]);
    expect(itemLines("Water", stored)).toEqual([]);
  });

  it("changes nothing when nothing was typed", () => {
    expect(writeItemLines("Rent", stored, itemLines("Rent", stored))).toEqual({
      edits: [],
      waiting: [],
    });
  });

  it("adds, edits and deletes lines under the item only", () => {
    const write = writeItemLines("Rent", stored, [
      { id: "who", kind: "heading2", depth: 0, text: "Landlord, Ana" },
      { id: "new", kind: "bulleted", depth: 0, text: "Pay by transfer" },
    ]);
    expect(write.waiting).toEqual([]);
    expect(write.edits).toEqual([
      { kind: "editLine", lineId: "who", markdown: "## Landlord, Ana" },
      {
        kind: "addLine",
        lineId: "new",
        parentId: "Rent",
        position: expect.any(String),
        markdown: "- Pay by transfer",
      },
      { kind: "deleteLine", lineId: "why" },
    ]);
    const added = write.edits[1];
    expect(added?.kind === "addLine" && added.position > "a").toBe(true);
  });

  it("moves only the lines whose order changed", () => {
    const [who, why] = itemLines("Rent", stored);
    if (!who || !why) throw new Error("No lines");
    const { edits } = writeItemLines("Rent", stored, [why, who]);
    expect(edits).toHaveLength(1);
    expect(edits[0]).toMatchObject({ kind: "moveLine", parentId: "Rent" });
  });

  it("keeps a new line with nothing typed in it waiting, after the line before it", () => {
    const blank: Line = { id: "blank", kind: "paragraph", depth: 0, text: " " };
    const { edits, waiting } = writeItemLines("Rent", stored, [
      ...itemLines("Rent", stored),
      blank,
    ]);
    expect(edits).toEqual([]);
    expect(waiting).toEqual([{ line: blank, after: "why" }]);
  });

  it("takes text, headings and lists, but never a task", () => {
    expect(itemLineRules.kinds).not.toContain("task");
    expect(itemLineRules.fits({ id: "a", kind: "task", depth: 0, text: "Call" })).toBe(false);
    expect(itemLineRules.fits({ id: "a", kind: "paragraph", depth: 0, text: "Call" })).toBe(true);
    expect(itemLineRules.after("heading2")).toBe("paragraph");
    expect(itemLineRules.after("bulleted")).toBe("bulleted");
    expect(itemLineRules.deepest("bulleted")).toBeGreaterThan(0);
    expect(itemLineRules.deepest("paragraph")).toBe(0);
  });
});

describe("positionAfter", () => {
  const section = sectionOf(
    [bill("Phone", "a"), bill("Rent", "c")],
    [heading("housing", "b", "## Housing")],
    "expense",
  );

  it("places an item between a line and the next", () => {
    const position = positionAfter(section, "Phone") ?? "";
    expect(position > "a" && position < "b").toBe(true);
    const underHeading = positionAfter(section, "housing") ?? "";
    expect(underHeading > "b" && underHeading < "c").toBe(true);
  });

  it("places an item after the last line at the end", () => {
    expect((positionAfter(section, "Rent") ?? "") > "c").toBe(true);
  });

  it("places nothing after a line that isn't stored in the section", () => {
    expect(positionAfter(section, "gone")).toBeNull();
  });
});
