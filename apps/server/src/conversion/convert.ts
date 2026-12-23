import { budgetRule, byPosition } from "@foyer/shared";
import { defaultMemberColour, isPosition, limitTitle, occurrenceOf } from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import type { SetAt } from "../documents/act";
import { keptDescription } from "../documents/google/event";
import { whenOnDays } from "../documents/google/times";
import { budgetKindFrom, draftChangeFrom, planFrom } from "./budget";
import { calendarPageOf } from "./calendar-page";
import type { SeriesInGoogle } from "./google-series";
import { Ledger, type Was } from "./ledger";
import { madeId } from "./made-id";
import { lineOfBlock, nestedInList, type PageLine, type PageRow, Pages } from "./page";
import { positionsAfter } from "./positions";
import { columnsOf, type NewItem, type NewRows } from "./rows";
import { asOneItem, type OneItem } from "./series";
import { budgetHeadingFrom, lineFrom, linesOfWords } from "./text";
import {
  seesToday,
  type TodaysHousehold,
  type TodaysItem,
  type TodaysLine,
  type TodaysPage,
  type TodaysSpace,
} from "./today";
import { whenOfEvent } from "./when";

/** What the conversion is given beside today's store. */
export type Given = {
  /** What Google has of the repeating events it was asked about. */
  series: readonly SeriesInGoogle[];
  /** The shared space that calendar pages go in, or empty for the first one. */
  calendarSpaceId: string;
};

/** Everything the new store should hold, but for ink and pictures' files, with what became of each
 *  of today's things. The same household always gives the same rows. */
export type Converted = { rows: NewRows; ledger: Ledger };

/** Turns today's household into the new store's rows, changing nothing. */
export async function convert(today: TodaysHousehold, given: Given): Promise<Converted> {
  const conversion = new Converter(today, given);
  return conversion.run();
}

const kindOf: Record<TodaysSpace["kind"], SpaceKind> = {
  inbox: SpaceKind.INBOX,
  personal: SpaceKind.ORDINARY,
  shared: SpaceKind.ORDINARY,
  budget: SpaceKind.BUDGET,
};

const wasOf: Record<TodaysItem["kind"], Was> = {
  task: "task",
  event: "event",
  note: "note",
  budget: "budget item",
};

type Child = { id: string; position: string; line: TodaysLine | null };

class Converter {
  readonly #today: TodaysHousehold;
  readonly #given: Given;
  readonly #ledger = new Ledger();
  readonly #pages: Pages;
  readonly #items: Map<string, TodaysItem>;
  readonly #spaces: Map<string, TodaysSpace>;
  readonly #children: Map<string, Child[]>;
  readonly #pagesOf: Map<string, TodaysPage[]>;
  readonly #zones: Map<string, string>;
  readonly #inGoogle: Map<string, TodaysHousehold["googleEvents"][number]>;
  readonly #linkedFromNotes: Set<string>;
  readonly #ticked: Set<string>;
  readonly #hidden: Set<string>;
  readonly #made = new Map<string, NewItem>();
  readonly #rows: NewRows;

  constructor(today: TodaysHousehold, given: Given) {
    this.#today = today;
    this.#given = given;
    this.#pages = new Pages(today);
    this.#items = new Map(today.items.map((item) => [item.id, item]));
    this.#spaces = new Map(today.spaces.map((space) => [space.id, space]));
    this.#children = Map.groupBy(
      [
        ...today.items.map((item) => ({ ...childOf(item), line: null })),
        ...today.lines.map((line) => ({ ...childOf(line), line })),
      ],
      ({ parentId }) => parentId,
    );
    const itemPages = today.pages.filter((page) => page.item_id !== null);
    this.#pagesOf = Map.groupBy(inNotesOrder(itemPages), ({ item_id }) => item_id ?? "");
    this.#zones = new Map(today.calendars.map((each) => [each.space_id, each.time_zone]));
    this.#inGoogle = new Map(today.googleEvents.map((each) => [each.item_id, each]));
    const pageIds = new Set(itemPages.map(({ id }) => id));
    this.#linkedFromNotes = new Set(
      today.stickers.flatMap(({ page_id, item_id }) =>
        item_id !== null && pageIds.has(page_id) ? [item_id] : [],
      ),
    );
    this.#ticked = new Set(today.completions.map(({ item_id }) => item_id));
    this.#hidden = new Set(today.items.filter((item) => this.#isHidden(item)).map(({ id }) => id));
    this.#rows = {
      currency: today.currency,
      ...{ members: [], items: [], spaces: [], positions: [], lines: [], ticks: [] },
      ...{ lastTicks: [], occurrences: [], budgetItems: [], statements: [], drafts: [] },
      ...{ draftChanges: [], versions: [], drawings: [] },
    };
  }

  async run(): Promise<Converted> {
    this.#convertMembers();
    this.#convertSpaces();
    const covered = this.#convertSeries();
    for (const item of this.#today.items) {
      if (this.#hidden.has(item.id)) this.#hide(item);
      else if (!this.#made.has(item.id) && !covered.has(item.id)) this.#convertItem(item);
    }
    for (const item of this.#today.items) {
      if (this.#made.has(item.id)) await this.#convertDocument(item);
    }
    await this.#convertCalendarPages();
    this.#placeInSpaces();
    await this.#convertInk();
    this.#convertTicks();
    this.#convertBudget();
    this.#accountForPictures();
    this.#noteTheRest();
    this.#rows.items.push(...this.#fromTheTop());
    return { rows: this.#rows, ledger: this.#ledger };
  }

  #convertMembers(): void {
    const { members } = this.#rows;
    for (const { id, name } of this.#today.members) {
      members.push({ id, name, colour: defaultMemberColour(members.map(({ colour }) => colour)) });
      this.#ledger.moved("member", id, "");
    }
  }

  #convertSpaces(): void {
    for (const space of this.#today.spaces) {
      const { id, kind, owner_id, name, created_by, created_at, archived, show_done } = space;
      this.#made.set(id, {
        ...blankItem(id, id),
        ...{ parent_id: null, title: name ?? "", created_by: created_by ?? "", created_at },
      });
      this.#rows.spaces.push({
        item_id: id,
        kind: kindOf[kind],
        owner_id: owner_id ?? created_by,
        shared: owner_id === null ? 1 : 0,
        colour: kind === "inbox" ? "" : space.colour,
        archived,
        show_done,
      });
      this.#ledger.moved("space", id, id);
    }
    for (const member of this.#today.members) {
      const seen = this.#inTodaysOrder().filter((space) => seesToday(member.id, space));
      positionsAfter(null, seen.length).forEach((position, index) => {
        const space_id = seen[index]?.id ?? "";
        this.#rows.positions.push({ member_id: member.id, space_id, position });
      });
    }
  }

  #inTodaysOrder(): TodaysSpace[] {
    const spaces = this.#today.spaces;
    return ["personal", "shared"].flatMap((kind) => spaces.filter((space) => space.kind === kind));
  }

  #convertSeries(): Set<string> {
    const covered = new Set<string>();
    const events = this.#today.items.filter((item) => item.kind === "event" && item.series_id);
    const records = new Map(this.#today.series.map((record) => [record.series_id, record]));
    const inGoogle = new Map(this.#given.series.map((series) => [series.seriesId, series]));
    const googleIds = new Map(
      [...this.#inGoogle].map(([id, { google_event_id }]) => [id, google_event_id]),
    );
    const spaceOf = new Map(
      this.#today.calendars.map((each) => [each.google_calendar_id, each.space_id]),
    );
    for (const [seriesId, all] of Map.groupBy(events, (event) => event.series_id ?? "")) {
      const record = records.get(seriesId);
      const home = spaceOf.get(record?.google_calendar_id ?? "") ?? all[0]?.space_id ?? "";
      const dates = all.filter((event) => event.space_id === home);
      if (dates.length === 0) continue;
      const one = asOneItem({
        events: dates,
        record,
        inGoogle: inGoogle.get(seriesId),
        timeZone: this.#zones.get(home) ?? "UTC",
        googleIds,
        isUsed: (event) => this.#isUsed(event),
      });
      if ("apart" in one) {
        const title = dates[0]?.title ?? "";
        const detail = `${dates.length} separate events: ${one.apart}`;
        const id = dates[0]?.id ?? "";
        this.#ledger.notice({ kind: "series apart", spaceId: home, words: title, detail, id });
      } else {
        this.#keepSeries(seriesId, home, one);
        for (const [id, day] of one.covered) {
          covered.add(id);
          this.#ledger.folded("event", id, home, seriesId, `It's the date ${day} of one item.`);
          if ((this.#items.get(id)?.description ?? "").trim() === "") continue;
          this.#ledger.folded("description", id, home, seriesId, stillGoogles);
        }
      }
    }
    return covered;
  }

  #keepSeries(seriesId: string, spaceId: string, one: OneItem): void {
    this.#made.set(seriesId, {
      ...blankItem(seriesId, spaceId),
      ...columnsOf(one.when),
      title: limitTitle(one.title),
      google_description: keptDescription(one.description),
      repeat: one.repeat,
      repeat_from: RepeatFrom.SCHEDULE,
      created_at: one.createdAt,
    });
    for (const { occurrence, when, skipped } of one.changed) {
      const row = { item_id: seriesId, occurrence, ...columnsOf(when), skipped: skipped ? 1 : 0 };
      this.#rows.occurrences.push(row);
    }
    for (const [id, day] of one.own) {
      const event = this.#items.get(id);
      if (event) this.#convertItem(event, { series_id: seriesId, occurrence: day });
    }
  }

  #convertItem(
    item: TodaysItem,
    of: { series_id: string; occurrence: string } = { series_id: "", occurrence: "" },
  ): void {
    const { id, kind, space_id, parent_id, position, title, created_by, created_at } = item;
    const repeats = kind === "task" || kind === "budget";
    const repeat = repeats ? (item.repeat ?? (kind === "budget" ? budgetRule : "")) : "";
    const fromTick = item.repeat_from === "completion";
    const setAt: SetAt = {};
    if (kind === "task" && repeat !== "") {
      setAt.when = [item.date_at, item.date_change_id];
      setAt.repeat = [item.repeat_at, item.repeat_change_id];
    }
    this.#made.set(id, {
      ...blankItem(id, space_id),
      ...columnsOf(this.#whenOf(item)),
      ...of,
      parent_id: parent_id ?? space_id,
      position,
      title: limitTitle(title),
      task: kind === "task" || item.paid_by_hand !== 0 ? 1 : 0,
      repeat,
      repeat_from: repeat === "" ? 0 : fromTick ? RepeatFrom.TICK : RepeatFrom.SCHEDULE,
      created_by: created_by ?? "",
      created_at,
      set_at: setAt,
    });
    if (kind === "budget") {
      const amount = { kind: budgetKindFrom(item.budget_kind), amount: item.amount ?? 0 };
      this.#rows.budgetItems.push({ item_id: id, ...amount });
    }
    this.#ledger.moved(wasOf[kind], id, space_id);
  }

  #whenOf(item: TodaysItem) {
    if (item.kind === "event") return whenOfEvent(item, this.#zones.get(item.space_id) ?? "UTC");
    if (item.kind === "note" || item.date === null) return null;
    if (item.time === null) return whenOnDays(item.date, item.date);
    return { starts: `${item.date}T${item.time}`, ends: "", timeZone: "" };
  }

  async #convertDocument(item: TodaysItem): Promise<void> {
    const { id, space_id } = item;
    const words = this.#wordsWrittenOn(item);
    const described: PageRow[] = await Promise.all(
      words.map(async (text, index) => ({
        row: "line" as const,
        line: {
          id: await madeId(`description:${id}:${index}`, item.created_at),
          ...{ kind: LineKind.TEXT, text, picture: null },
          ...{ createdBy: item.created_by ?? "", createdAt: item.created_at },
        },
      })),
    );
    const children = this.#childrenOf(id);
    const pages = this.#pagesOf.get(id) ?? [];
    const inside = new Set(children.map((child) => child.id));
    const onPage = await this.#pages.rowsOf(pages, {
      ledger: this.#ledger,
      spaceId: space_id,
      isChild: (itemId) => inside.has(itemId),
      isHidden: (itemId) => this.#hidden.has(itemId),
    });
    const placed = new Set(onPage.flatMap((row) => (row.row === "child" ? [row.id] : [])));
    const rest = children.filter((child) => !placed.has(child.id));
    const first = [...described, ...onPage];
    const fits = first.length === 0 && rest.every(({ position }) => isPosition(position));
    const positions = positionsAfter(null, first.length + rest.length);
    first.forEach((row, index) => {
      const position = positions[index] ?? "";
      if (row.row === "child") this.#place(row.id, position);
      else this.#addLine(row.line, { parentId: id, spaceId: space_id, position });
    });
    rest.forEach((child, index) => {
      const position = fits ? child.position : (positions[first.length + index] ?? "");
      if (child.line) this.#convertLine(child.line, position);
      else this.#place(child.id, position);
    });
  }

  #wordsWrittenOn(item: TodaysItem): string[] {
    const { id, space_id, description, title, kind } = item;
    if (description.trim() === "") return [];
    const inGoogle = this.#inGoogle.get(id)?.description;
    const made = this.#made.get(id);
    if (made && item.described_here === 0 && inGoogle === description) {
      made.google_description = keptDescription(description);
      this.#ledger.moved("description", id, space_id, id, stillGoogles);
      return [];
    }
    this.#ledger.moved("description", id, space_id, id, "It's now the document's first lines.");
    if (kind === "task") {
      const notice = { kind: "old description", spaceId: space_id, words: title, id } as const;
      this.#ledger.notice(notice);
    }
    return linesOfWords(description);
  }

  #convertLine(line: TodaysLine, position: string): void {
    const { id, space_id, parent_id, markdown, budget_kind, created_by, created_at } = line;
    const inBudget = this.#spaces.get(space_id)?.kind === "budget";
    const atTop = inBudget && parent_id === null;
    const { kind, text } = atTop ? budgetHeadingFrom(markdown) : lineFrom(markdown);
    const made = { createdBy: created_by, createdAt: created_at };
    this.#addLine(
      { id, kind, text, picture: null, ...made },
      { parentId: parent_id ?? space_id, spaceId: space_id, position },
      atTop ? budgetKindFrom(budget_kind) : BudgetKind.UNSPECIFIED,
    );
    const nested = lineFrom(markdown).nested ? nestedInList : undefined;
    this.#ledger.moved("line", id, space_id, id, nested);
    if (atTop && budgetHeadingFrom(markdown).wasPlain) {
      const notice = { kind: "budget heading", spaceId: space_id, words: text, id } as const;
      this.#ledger.notice(notice);
    }
  }

  #addLine(
    { id, kind, text, picture, createdBy, createdAt }: PageLine,
    { parentId, spaceId, position }: { parentId: string; spaceId: string; position: string },
    budgetKind = BudgetKind.UNSPECIFIED,
  ): void {
    this.#rows.lines.push({
      ...{ id, parent_id: parentId, space_id: spaceId, position, kind, text },
      picture_id: picture?.id ?? null,
      width: picture?.width ?? null,
      height: picture?.height ?? null,
      ...{ budget_kind: budgetKind, created_by: createdBy, created_at: createdAt },
    });
  }

  #place(id: string, position: string): void {
    const item = this.#made.get(id);
    if (item) item.position = position;
  }

  #placeInSpaces(): void {
    for (const space of this.#today.spaces) {
      const rows = this.#childrenOf(space.id);
      const inList = rows.filter(({ line, id }) => line !== null || this.#hasRow(id));
      const kept = inList.filter(({ position }) => isPosition(position));
      for (const { line, position } of kept) if (line) this.#convertLine(line, position);
      const unplaced = inList.filter(({ position }) => !isPosition(position));
      const notes = [...this.#made.values()]
        .filter((item) => item.parent_id === space.id && this.#isOffList(item.id))
        .sort((a, b) => a.created_at - b.created_at || (a.id < b.id ? -1 : 1));
      const last =
        kept
          .map(({ position }) => position)
          .sort()
          .at(-1) ?? null;
      const after = [...unplaced, ...notes.map(({ id }) => ({ id, line: null }))];
      const positions = positionsAfter(last, after.length);
      after.forEach(({ id, line }, index) => {
        if (line) this.#convertLine(line, positions[index] ?? "");
        else this.#place(id, positions[index] ?? "");
      });
      for (const item of this.#made.values()) {
        const today = this.#items.get(item.id);
        const isRow = today?.kind !== "event" || this.#hasRow(item.id);
        if (item.parent_id === space.id && today && !isRow) item.position = "";
      }
    }
  }

  #isOffList(id: string): boolean {
    const today = this.#items.get(id);
    if (!today) return this.#made.get(id)?.repeat === "";
    return today.kind === "note" && !this.#hasRow(id);
  }

  #hasRow(id: string): boolean {
    const kind = this.#items.get(id)?.kind;
    return kind === "task" || kind === "budget" || this.#holdsTask(id);
  }

  #holdsTask(id: string): boolean {
    return (this.#children.get(id) ?? []).some(
      (child) => this.#items.get(child.id)?.kind === "task" || this.#holdsTask(child.id),
    );
  }

  #childrenOf(id: string): Child[] {
    const children = (this.#children.get(id) ?? []).filter((child) => !this.#hidden.has(child.id));
    const isLast = (child: Child) => (isPosition(child.position) ? 0 : 1);
    return children.sort((a, b) => isLast(a) - isLast(b) || byPosition(a, b));
  }

  #isUsed(event: TodaysItem): boolean {
    const { id, parent_id, described_here, description } = event;
    return (
      parent_id !== null ||
      this.#children.has(id) ||
      this.#pagesOf.has(id) ||
      this.#linkedFromNotes.has(id) ||
      (described_here !== 0 && description.trim() !== "") ||
      this.#ticked.has(id)
    );
  }

  #isHidden(item: TodaysItem): boolean {
    const pages = this.#pagesOf.get(item.id) ?? [];
    return (
      item.kind === "note" &&
      item.title.trim() === "" &&
      item.description.trim() === "" &&
      pages.some(({ strokes }) => strokes > 0) &&
      !this.#children.has(item.id) &&
      pages.every(({ id }) => !this.#pages.hasWords(id) && this.#pages.stickersOn(id).length === 0)
    );
  }

  #hide(item: TodaysItem): void {
    const { id, space_id } = item;
    this.#ledger.leftOut("note", id, space_id, "It has only a drawing and no title.");
    const pages = this.#pagesOf.get(id) ?? [];
    for (const block of pages.flatMap((page) => this.#pages.textOn(page.id))) {
      this.#ledger.leftOut("text", block.id, space_id, blankText);
    }
  }

  async #convertCalendarPages(): Promise<void> {
    const pages = this.#today.pages.filter(({ item_id }) => item_id === null);
    const spaceId = this.#calendarSpace();
    for (const page of pages) {
      const { title, date } = calendarPageOf(page.id);
      for (const { id } of this.#pages.stickersOn(page.id)) {
        this.#ledger.leftOut("sticker", id, spaceId, "The item's own date says it.");
      }
      const blocks = this.#pages.textOn(page.id);
      if (!this.#pages.hasWords(page.id)) {
        for (const { id } of blocks) this.#ledger.leftOut("text", id, spaceId, blankText);
        continue;
      }
      if (spaceId === "") {
        for (const { id } of blocks) this.#ledger.undecided("text", id, "", needsSpace);
        this.#ledger.notice({ kind: "calendar page", spaceId, words: title, id: page.id });
        continue;
      }
      const id = await madeId(`note:${page.id}`, page.created_at);
      this.#made.set(id, {
        ...blankItem(id, spaceId),
        ...columnsOf(whenOnDays(date, date)),
        ...{ title, created_by: page.created_by, created_at: page.created_at },
      });
      this.#ledger.notice({ kind: "calendar page", spaceId, words: title, id });
      const positions = positionsAfter(null, blocks.length);
      blocks.forEach((block, index) => {
        const line = lineOfBlock(block, spaceId, this.#ledger);
        this.#addLine(line, { parentId: id, spaceId, position: positions[index] ?? "" });
      });
    }
  }

  #calendarSpace(): string {
    const shared = this.#inTodaysOrder().filter((space) => space.owner_id === null);
    const chosen = shared.find(({ id }) => id === this.#given.calendarSpaceId);
    return (chosen ?? shared.find(({ archived }) => archived === 0))?.id ?? "";
  }

  async #convertInk(): Promise<void> {
    for (const page of this.#today.pages) {
      if (page.strokes === 0) continue;
      const item = page.item_id === null ? null : this.#items.get(page.item_id);
      const spaceId = item?.space_id ?? this.#calendarSpace();
      if (spaceId === "") {
        this.#ledger.undecided("ink", page.id, "", needsSpace);
        const words = calendarPageOf(page.id).title;
        if (!this.#pages.hasWords(page.id)) {
          this.#ledger.notice({ kind: "calendar page", spaceId, words, id: page.id });
        }
        continue;
      }
      const id = await madeId(`drawing:${page.id}`, page.created_at);
      const hidden = item !== null && item !== undefined && this.#hidden.has(item.id);
      this.#rows.drawings.push({
        id,
        page_id: page.id,
        item_id: item && !hidden ? item.id : null,
        space_id: spaceId,
        ...{ width: page.width, height: page.height, guides: page.guides },
        date: page.item_id === null ? calendarPageOf(page.id).date : "",
        under: this.#pages.under(page.id),
      });
      this.#ledger.moved("ink", page.id, spaceId, id, "It's stored, and doesn't show yet.");
      if (hidden) {
        const detail = new Date(item.created_at).toISOString().slice(0, 10);
        this.#ledger.notice({ kind: "hidden note", spaceId, words: "", detail, id });
      }
    }
  }

  #convertTicks(): void {
    const { ticks, lastTicks } = this.#rows;
    for (const tick of this.#today.completions) {
      const { id, item_id, done_by, done_at, tick_change_id } = tick;
      const spaceId = this.#items.get(item_id)?.space_id ?? "";
      const occurrence = this.#occurrenceOfTick(item_id, tick.occurrence);
      if (occurrence === null) {
        const isOld = this.#made.has(item_id);
        this.#ledger.leftOut("tick", id, spaceId, isOld ? oldTick : "What it ticked is left out.");
        continue;
      }
      ticks.push({ id, item_id, occurrence, done_by, done_at, change_id: tick_change_id ?? "" });
      this.#ledger.moved("tick", id, spaceId);
    }
    for (const last of this.#today.lastTicks) {
      const occurrence = this.#occurrenceOfTick(last.item_id, last.occurrence);
      if (occurrence !== null) lastTicks.push({ ...last, occurrence });
    }
  }

  #occurrenceOfTick(itemId: string, was: string): string | null {
    const item = this.#made.get(itemId);
    if (!item) return null;
    if (item.repeat !== "") return was;
    const outwards = this.#outwardsFrom(itemId).map((each) => ({
      item: {
        task: each.task !== 0,
        when: each.starts
          ? { starts: each.starts, ends: each.ends, timeZone: each.time_zone }
          : undefined,
        repeat: each.repeat,
        repeatFrom: each.repeat_from,
      },
      history: {},
    }));
    const now = occurrenceOf(outwards, item.starts.slice(0, 10), "UTC");
    if (now === "") return was;
    return was === "" ? now : was === now ? null : was;
  }

  #outwardsFrom(itemId: string): NewItem[] {
    const found: NewItem[] = [];
    let at = this.#made.get(itemId);
    while (at && !found.includes(at)) {
      found.push(at);
      at = this.#made.get(at.parent_id ?? "");
    }
    return found;
  }

  #convertBudget(): void {
    const { statements, drafts, draftChanges, versions, spaces } = this.#rows;
    const budgetId = spaces.find(({ kind }) => kind === SpaceKind.BUDGET)?.item_id ?? "";
    for (const { id, item_id, day, balance, rate, set_by, set_at } of this.#today.statements) {
      statements.push({ id, item_id, on_day: day, balance, rate, set_by, set_at });
      this.#ledger.moved("debt statement", id, budgetId);
    }
    for (const draft of this.#today.drafts) {
      drafts.push({ ...draft });
      this.#ledger.moved("draft", draft.id, budgetId);
    }
    for (const change of this.#today.draftChanges) {
      draftChanges.push(draftChangeFrom(change, this.#today));
      this.#ledger.moved("draft change", change.id, budgetId);
    }
    for (const version of this.#today.versions) {
      versions.push({ ...version, plan: planFrom(version.plan, budgetId) });
      this.#ledger.moved("earlier plan", version.id, budgetId);
    }
  }

  #accountForPictures(): void {
    const shown = new Map(
      this.#rows.lines.flatMap(({ picture_id, space_id }) =>
        picture_id === null ? [] : [[picture_id, space_id]],
      ),
    );
    const arrived = new Set(this.#today.images.map(({ id }) => id));
    for (const { id } of this.#today.images) {
      const spaceId = shown.get(id);
      if (spaceId !== undefined) this.#ledger.moved("picture file", id, spaceId);
      else this.#ledger.leftOut("picture file", id, "", "No note shows it.");
    }
    for (const { picture_id, space_id, text, id } of this.#rows.lines) {
      if (picture_id === null || arrived.has(picture_id)) continue;
      const notice = { kind: "missing picture", spaceId: space_id, words: text, id } as const;
      this.#ledger.notice(notice);
    }
  }

  #noteTheRest(): void {
    for (const { id, member_id, name } of this.#today.otherCalendars) {
      const inbox = this.#today.spaces.find(
        ({ kind, owner_id }) => kind === "inbox" && owner_id === member_id,
      );
      const spaceId = inbox?.id ?? "";
      this.#ledger.leftOut("other calendar", id, spaceId, "It moves with the Google connection.");
      this.#ledger.notice({ kind: "other calendar", spaceId, words: name, id });
    }
    const nested = this.#ledger.entries.filter(({ why }) => why === nestedInList);
    const parents = new Map(this.#rows.lines.map((line) => [line.id, line.parent_id]));
    for (const [id, lines] of Map.groupBy(nested, (entry) => parents.get(entry.id) ?? "")) {
      const item = this.#made.get(id);
      this.#ledger.notice({
        ...{ kind: "nested lists", spaceId: item?.space_id ?? "", words: item?.title ?? "", id },
        detail: lines.length === 1 ? "1 line" : `${lines.length} lines`,
      });
    }
  }

  #fromTheTop(): NewItem[] {
    const depth = (item: NewItem) => this.#outwardsFrom(item.id).length;
    return [...this.#made.values()]
      .map((item) => ({ item, depth: depth(item) }))
      .sort((a, b) => a.depth - b.depth || (a.item.id < b.item.id ? -1 : 1))
      .map(({ item }) => item);
  }
}

const stillGoogles = "It's still from Google, over the document.";
const blankText = "It's blank.";
const needsSpace = "There's no shared space for what's on calendar pages.";
const oldTick = "It's from when the task repeated on its own, and would tick it now.";

function inNotesOrder(pages: readonly TodaysPage[]): TodaysPage[] {
  const isFirst = ({ id, item_id }: TodaysPage) => (id === `item:${item_id}` ? 0 : 1);
  return [...pages].sort((a, b) => isFirst(a) - isFirst(b) || (a.id < b.id ? -1 : 1));
}

function childOf(thing: {
  id: string;
  parent_id: string | null;
  space_id: string;
  position: string;
}) {
  const { id, parent_id, space_id, position } = thing;
  return { id, position, parentId: parent_id ?? space_id };
}

function blankItem(id: string, spaceId: string): NewItem {
  return {
    ...{ id, parent_id: spaceId, space_id: spaceId, position: "", title: "", task: 0 },
    google_description: "",
    ...{ starts: "", ends: "", time_zone: "", repeat: "", repeat_from: RepeatFrom.UNSPECIFIED },
    ...{ series_id: "", occurrence: "", created_by: "", created_at: 0, set_at: {} },
  };
}
