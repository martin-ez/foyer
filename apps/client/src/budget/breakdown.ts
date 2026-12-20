import { type BudgetKindName, budgetKinds } from "@foyer/shared";
import { readTypedText } from "../text/typed-text";
import { type BudgetDocument, type BudgetSection, kindNames } from "./budget-document";

/** What the breakdown has opened: the month, a kind of money going out, or headings within a
 *  kind, each within the one before. */
export type BreakdownStep = { readonly kind: BudgetKindName; readonly headings: readonly string[] };

/** A line of a step, and its strip's cut: a kind, a heading with how many items are under it, or
 *  an item under no heading, with what it comes to in a month. Kinds and headings open. Laid over
 *  by a draft, it says what the draft does to it, and what the plan has where that differs. */
export type BreakdownPart = {
  readonly id: string;
  readonly name: string;
  readonly kind: BudgetKindName;
  readonly amount: number;
  readonly items: number | null;
  /** A heading's items, those under the headings below it too, in the list's order: none for a
   *  kind or an item. */
  readonly under: readonly BreakdownPart[];
  readonly opens: boolean;
  readonly drafted: Drafted;
};

/** What a draft does to a part or a step of the breakdown: adds it, changes what it comes to from
 *  `was`, takes it out, or leaves it as the plan has it, which is also how the plan itself reads. */
export type Drafted =
  | { readonly is: "added" | "removed" | "same" }
  | { readonly is: "changed"; readonly was: number };

/** A cut of a strip: the part it's for, as long as `amount`, cut in dashes when it's what a draft
 *  takes `out`. */
export type StripPart = {
  readonly part: BreakdownPart;
  readonly amount: number;
  readonly out: boolean;
};

/** The cuts of `level`'s strip, in its parts' order: a part with something in it, as long as what it
 *  comes to, and what a draft takes out, or takes to nothing, as long as what the plan has. A part
 *  with nothing in it has no cut. */
export function stripParts(level: BreakdownLevel): StripPart[] {
  return level.parts.flatMap((part): StripPart[] => {
    const { drafted } = part;
    const toNothing = part.amount === 0 && drafted.is === "changed";
    const amount = toNothing ? drafted.was : part.amount;
    if (amount <= 0) return [];
    return [{ part, amount, out: toNothing || drafted.is === "removed" }];
  });
}

/** One step of the breakdown: what it breaks down, the parts it lists, in the list's order, the
 *  whole its strip's width stands for, and the whole each part's share is of. The month's strip
 *  stands for its income, or what goes out when that's more, and shares are of what goes out. */
export type BreakdownLevel = {
  readonly id: string;
  readonly name: string;
  readonly kind: BudgetKindName | null;
  readonly amount: number;
  readonly whole: number;
  readonly shareOf: number;
  /** What comes in a month, which the month's cuts can run past, or null for a kind or a heading. */
  readonly comesIn: number | null;
  readonly parts: readonly BreakdownPart[];
  readonly drafted: Drafted;
};

const same: Drafted = { is: "same" };

/** The steps from the month to `step`, the month first, laid over `plan`'s when the document is a
 *  draft's, each item over the plan's wherever the plan has it in the kind. A kind or a heading
 *  that's gone, or that holds nothing, ends the steps where it would have been. */
export function breakdownLevels(
  document: BudgetDocument,
  step: BreakdownStep | null,
  plan?: BudgetDocument,
): BreakdownLevel[] {
  const levels = levelsOf(document, step);
  if (!plan) return levels;
  const planned = levelsOf(plan, step);
  const plannedItems = new Map(
    (planned[1]?.parts ?? []).flatMap(itemsOf).map((item) => [item.id, item] as const),
  );
  return levels.map((level, index) => {
    const was = planned[index];
    const wasParts = new Map(
      was?.id === level.id ? was.parts.map((part) => [part.id, part] as const) : [],
    );
    const wasPart = (part: BreakdownPart) =>
      level.kind !== null && isItem(part) ? plannedItems.get(part.id) : wasParts.get(part.id);
    return {
      ...level,
      drafted: was?.id === level.id ? draftedFrom(level.amount, was.amount) : { is: "added" },
      parts: level.parts.map((part) => {
        const under = part.under.map((item) => laidOver(item, plannedItems.get(item.id)));
        return { ...laidOver(part, wasPart(part)), under };
      }),
    };
  });
}

function isItem(part: BreakdownPart): boolean {
  return part.items === null;
}

function itemsOf(part: BreakdownPart): readonly BreakdownPart[] {
  return isItem(part) ? [part] : part.under;
}

function laidOver(part: BreakdownPart, was: BreakdownPart | undefined): BreakdownPart {
  if (part.drafted.is === "removed") return part;
  return { ...part, drafted: was ? draftedFrom(part.amount, was.amount) : { is: "added" } };
}

function draftedFrom(amount: number, was: number): Drafted {
  return amount === was ? same : { is: "changed", was };
}

function levelsOf(document: BudgetDocument, step: BreakdownStep | null): BreakdownLevel[] {
  const month = monthLevel(document);
  if (!step) return [month];
  const opened = month.parts.find(({ id }) => id === step.kind);
  const section = document.sections.find(({ kind }) => kind === step.kind);
  if (!opened?.opens || !section) return [month];
  const levels = [month];
  let group: Group = groupsOf(section);
  levels.push(levelOf(step.kind, kindNames[step.kind], step.kind, group));
  for (const headingId of step.headings) {
    const next = group.groups.find(({ id }) => id === headingId);
    if (!next || next.items === 0) break;
    group = next;
    levels.push(levelOf(next.id, next.name, step.kind, next));
  }
  return levels;
}

/** The kinds of money going out, in the strip's order. */
export const kindsOut: readonly BudgetKindName[] = budgetKinds.filter((kind) => kind !== "income");

function monthLevel(document: BudgetDocument): BreakdownLevel {
  const sumOf = (kind: BudgetKindName) =>
    document.sections.find((section) => section.kind === kind)?.sum ?? 0;
  const income = sumOf("income");
  const parts = kindsOut.map(
    (kind): BreakdownPart => ({
      id: kind,
      name: kindNames[kind],
      kind,
      amount: sumOf(kind),
      items: null,
      under: [],
      opens: sumOf(kind) > 0,
      drafted: same,
    }),
  );
  return {
    id: "month",
    name: "The month",
    kind: null,
    amount: document.out,
    whole: Math.max(income, document.out),
    shareOf: document.out,
    comesIn: income,
    parts,
    drafted: same,
  };
}

type Group = {
  readonly id: string;
  readonly name: string;
  readonly level: number;
  readonly groups: Group[];
  readonly loose: { id: string; name: string; amount: number; out: boolean }[];
  amount: number;
  items: number;
};

const headingLevels: Partial<Record<string, number>> = { heading2: 2, heading3: 3 };

function groupsOf(section: BudgetSection): Group {
  const top: Group = {
    id: section.kind,
    name: "",
    level: 1,
    groups: [],
    loose: [],
    amount: 0,
    items: 0,
  };
  const open = [top];
  for (const line of section.lines) {
    const level = headingLevels[line.kind];
    if (level !== undefined) {
      while ((open.at(-1)?.level ?? 0) >= level) open.pop();
      const group: Group = {
        id: line.id,
        name: plainText(line.text),
        level,
        groups: [],
        loose: [],
        amount: 0,
        items: 0,
      };
      open.at(-1)?.groups.push(group);
      open.push(group);
      continue;
    }
    if (line.kind !== "budget") continue;
    const amount = section.monthly.get(line.id) ?? 0;
    const out = section.takenOut.has(line.id);
    open.at(-1)?.loose.push({ id: line.id, name: line.text.trim(), amount, out });
    if (out || section.paidOff.has(line.id)) continue;
    for (const group of open) {
      group.amount += amount;
      group.items += 1;
    }
  }
  return top;
}

function levelOf(id: string, name: string, kind: BudgetKindName, group: Group): BreakdownLevel {
  const headings = group.groups.map(
    (each): BreakdownPart => ({
      id: each.id,
      name: each.name,
      kind,
      amount: each.amount,
      items: each.items,
      under: itemsUnder(each, kind),
      opens: each.amount > 0,
      drafted: same,
    }),
  );
  const parts = [...looseParts(group, kind), ...headings].filter(({ amount }) => amount > 0);
  return {
    id,
    name,
    kind,
    amount: group.amount,
    whole: group.amount,
    shareOf: group.amount,
    comesIn: null,
    parts,
    drafted: same,
  };
}

function looseParts(group: Group, kind: BudgetKindName): BreakdownPart[] {
  return group.loose.map(
    ({ id, name, amount, out }): BreakdownPart => ({
      id,
      name,
      kind,
      amount,
      items: null,
      under: [],
      opens: false,
      drafted: out ? { is: "removed" } : same,
    }),
  );
}

function itemsUnder(group: Group, kind: BudgetKindName): BreakdownPart[] {
  return [
    ...looseParts(group, kind),
    ...group.groups.flatMap((each) => itemsUnder(each, kind)),
  ].filter(({ amount }) => amount > 0);
}

function plainText(typed: string): string {
  return readTypedText(typed)
    .map(({ text }) => text)
    .join("")
    .trim();
}

/** Where a strip's cuts lie across it, and its bare paper after them. */
export type StripCuts = {
  readonly cuts: readonly { readonly x: number; readonly width: number }[];
  readonly bare: { readonly x: number; readonly width: number } | null;
};

/** Where cuts of `amounts` lie across a strip `width` points wide that stands for `whole`, `gap`
 *  apart: each as long as its share of the whole, but at least `least`, with what's left of the
 *  whole after them as bare paper. With nothing to cut, the strip is all bare paper. */
export function stripCuts(
  amounts: readonly number[],
  whole: number,
  width: number,
  gap: number,
  least: number,
): StripCuts {
  const cut = amounts.reduce((sum, amount) => sum + amount, 0);
  const total = Math.max(whole, cut);
  if (total <= 0) return { cuts: [], bare: { x: 0, width } };
  const left = total - cut;
  const lengths = left > 0 ? [...amounts, left] : [...amounts];
  const room = Math.max(0, width - gap * (lengths.length - 1));
  const sizes = shared(lengths, room, Math.min(least, room / lengths.length));
  let x = 0;
  const boxes = sizes.map((size) => {
    const box = { x, width: size };
    x += size + gap;
    return box;
  });
  return left > 0
    ? { cuts: boxes.slice(0, -1), bare: boxes.at(-1) ?? null }
    : { cuts: boxes, bare: null };
}

/** Where a strip's `cuts`, cut from `amounts` in turn, run past `edge`, such as the income: from as
 *  far along the cuts as `edge` is along the amounts to the end of the last cut with something in
 *  it, or null when the amounts come to no more than `edge`. */
export function pastEdge(
  amounts: readonly number[],
  cuts: StripCuts["cuts"],
  edge: number,
): { readonly x: number; readonly width: number } | null {
  const end = cuts[amounts.findLastIndex((amount) => amount > 0)];
  if (!end) return null;
  let before = 0;
  for (const [index, amount] of amounts.entries()) {
    const cut = cuts[index];
    if (cut && amount > 0 && before + amount > edge) {
      const x = cut.x + (Math.max(0, edge - before) / amount) * cut.width;
      return { x, width: end.x + end.width - x };
    }
    before += amount;
  }
  return null;
}

function shared(lengths: readonly number[], room: number, least: number): number[] {
  const fixed = new Set<number>();
  for (;;) {
    const free = lengths.reduce((sum, length, index) => (fixed.has(index) ? sum : sum + length), 0);
    const freeRoom = room - fixed.size * least;
    const sizes = lengths.map((length, index) =>
      fixed.has(index) ? least : free > 0 ? (length / free) * freeRoom : 0,
    );
    const short = sizes.findIndex((size, index) => !fixed.has(index) && size < least);
    if (short === -1) return sizes;
    fixed.add(short);
  }
}
