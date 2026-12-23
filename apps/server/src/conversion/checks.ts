import { timestampMs } from "@bufbuild/protobuf/wkt";
import { addMonths, mergeRuns, readBlockMarkdown } from "@foyer/shared";
import {
  dayOf,
  occurrenceOf,
  occurrencesBetween,
  plainText,
  readText,
  type SeriesHistory,
  type SeriesItem,
  shownIn,
} from "@foyer/shared/documents";
import type { Item, Tick } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { checkBudget } from "./budget-check";
import { Check, type CheckResult } from "./check";
import type { Entry, Ledger, Was } from "./ledger";
import { Received } from "./received";
import {
  seesToday,
  type TodaysCompletion,
  type TodaysHousehold,
  type TodaysItem,
  type TodaysSpace,
} from "./today";
import { whenOfEvent } from "./when";

/** What the checks compare: today's household, what the conversion says became of each thing, and
 *  the new store, which they read as each member's devices do. */
export type Compared = { today: TodaysHousehold; ledger: Ledger; sql: SqlStorage; now: number };

/** Checks everything in the new store but ink's strokes and pictures' files against today's. */
export function checkRows({ today, ledger, sql, now }: Compared): CheckResult[] {
  const received = new Map(today.members.map(({ id }) => [id, new Received(sql, id)]));
  const against = { today, ledger, received, now };
  return [
    checkNothingIsMissing(against),
    checkWords(against),
    checkWhoSeesWhat(against),
    checkToday(against),
    checkCalendar(against),
    checkBudget(today, [...received.values()], new Date(now).toISOString().slice(0, 10)),
  ];
}

type Against = {
  today: TodaysHousehold;
  ledger: Ledger;
  received: Map<string, Received>;
  now: number;
};

type Thing = { was: Was; id: string; words: string; spaceId: string };

function thingsIn(today: TodaysHousehold): Thing[] {
  const itemOf = new Map(today.items.map((item) => [item.id, item]));
  const pageOf = new Map(today.pages.map((page) => [page.id, page]));
  const groupOf = new Map(today.groups.map((group) => [group.id, group]));
  const budgetId = today.spaces.find(({ kind }) => kind === "budget")?.id ?? "";
  const onPage = (pageId: string | undefined) => {
    const item = itemOf.get(pageOf.get(pageId ?? "")?.item_id ?? "");
    return { words: item?.title ?? "", spaceId: item?.space_id ?? "" };
  };
  const onItem = (itemId: string) => {
    const item = itemOf.get(itemId);
    return { words: item?.title ?? "", spaceId: item?.space_id ?? "" };
  };
  const kinds = { task: "task", event: "event", note: "note", budget: "budget item" } as const;
  const inBudget = { words: "", spaceId: budgetId };
  return [
    ...today.members.map(({ id }) => ({ was: "member" as const, id, words: "", spaceId: "" })),
    ...today.spaces.map(({ id, name }) => ({
      ...{ was: "space" as const, id, words: name ?? "", spaceId: id },
    })),
    ...today.items.map(({ id, kind }) => ({ was: kinds[kind], id, ...onItem(id) })),
    ...today.items
      .filter(({ description }) => description.trim() !== "")
      .map(({ id }) => ({ was: "description" as const, id, ...onItem(id) })),
    ...today.lines.map(({ id, space_id, markdown }) => ({
      ...{ was: "line" as const, id, words: wordsOf(markdown), spaceId: space_id },
    })),
    ...today.blocks.map(({ id, group_id }) => ({
      ...{ was: "text" as const, id, ...onPage(groupOf.get(group_id)?.page_id) },
    })),
    ...today.stickers.map(({ id, kind, page_id }) => ({
      ...{ was: kind === "image" ? ("picture" as const) : ("sticker" as const), id },
      ...onPage(page_id),
    })),
    ...today.images.map(({ id, page_id }) => ({
      ...{ was: "picture file" as const, id, ...onPage(page_id) },
    })),
    ...today.pages
      .filter(({ strokes }) => strokes > 0)
      .map(({ id }) => ({ was: "ink" as const, id, ...onPage(id) })),
    ...today.completions.map(({ id, item_id }) => ({
      ...{ was: "tick" as const, id, ...onItem(item_id) },
    })),
    ...today.statements.map(({ id }) => ({ was: "debt statement" as const, id, ...inBudget })),
    ...today.drafts.map(({ id }) => ({ was: "draft" as const, id, ...inBudget })),
    ...today.draftChanges.map(({ id }) => ({ was: "draft change" as const, id, ...inBudget })),
    ...today.versions.map(({ id }) => ({ was: "earlier plan" as const, id, ...inBudget })),
    ...today.otherCalendars.map(({ id }) => ({
      ...{ was: "other calendar" as const, id, words: "", spaceId: "" },
    })),
  ];
}

function checkNothingIsMissing({ today, ledger, received }: Against): CheckResult {
  const check = new Check("Nothing is unaccounted for");
  const entries = Map.groupBy(ledger.entries, ({ was, id }) => `${was} ${id}`);
  const there = new Set([...received.values()].flatMap((each) => [...each.ids()]));
  for (const { was, id, words, spaceId } of thingsIn(today)) {
    const [entry, ...more] = entries.get(`${was} ${id}`) ?? [];
    const say = (holds: boolean, detail: string) => check.expect(holds, spaceId, words, detail);
    if (!entry) say(false, `This ${was} isn't listed.`);
    else if (more.length > 0) say(false, `This ${was} is listed ${more.length + 1} times.`);
    else if (entry.fate === "undecided") say(false, `This ${was} needs a place: ${entry.why}`);
    else if (!("into" in entry)) say(true, "");
    else say(there.has(entry.into), `This ${was} isn't in the new store.`);
  }
  return check.result;
}

function checkWords({ today, ledger, received }: Against): CheckResult {
  const check = new Check("The words match");
  const all = [...received.values()];
  const itemNow = (id: string) => all.map(({ items }) => items.get(id)).find((item) => item);
  const lineNow = (id: string) => all.map(({ lines }) => lines.get(id)).find((line) => line);
  const documentOf = (id: string) => all.find(({ items }) => items.has(id))?.linesIn(id) ?? [];
  const fates = new Map(ledger.entries.map((entry) => [`${entry.was} ${entry.id}`, entry]));
  const spaceOf = new Map(thingsIn(today).map(({ was, id, spaceId }) => [`${was} ${id}`, spaceId]));
  const intoOf = (entry: Entry | undefined) => (entry && "into" in entry ? entry.into : null);

  for (const { id, name } of today.members) {
    const now = all.map(({ members }) => members.get(id)).find((member) => member);
    check.expect(now?.name === name, "", name, "This name is different.");
  }
  for (const { id, name } of today.spaces) {
    check.expect(itemNow(id)?.title === (name ?? ""), id, name ?? "", "Its name is different.");
  }
  const kinds = { task: "task", event: "event", note: "note", budget: "budget item" } as const;
  for (const { id, kind, title, space_id, description } of today.items) {
    const into = intoOf(fates.get(`${kinds[kind]} ${id}`));
    if (into !== null) {
      check.expect(itemNow(into)?.title === title, space_id, title, "Its title is different.");
    } else check.expect(title.trim() === "", space_id, title, "Its title is lost.");
    if (description.trim() === "") continue;
    const where = intoOf(fates.get(`description ${id}`));
    if (where === null) {
      const google = today.googleEvents.find(({ item_id }) => item_id === id)?.description;
      check.expect(google === description, space_id, title, "Google has other words for it.");
      continue;
    }
    const said = documentOf(where)
      .map(({ text }) => plainText(text))
      .join("");
    const words = withoutBreaks(description);
    check.expect(said.startsWith(words), space_id, title, "Its description is different.");
  }
  for (const { id, markdown, space_id } of today.lines) {
    const same = sameText(lineNow(id)?.text, markdown);
    check.expect(same, space_id, wordsOf(markdown), "This line is different.");
  }
  for (const { id, markdown } of today.blocks) {
    const entry = fates.get(`text ${id}`);
    if (entry?.fate === "undecided") continue;
    const into = intoOf(entry);
    const same =
      into === null ? wordsOf(markdown).trim() === "" : sameText(lineNow(into)?.text, markdown);
    check.expect(
      same,
      spaceOf.get(`text ${id}`) ?? "",
      wordsOf(markdown),
      "This line of a note is different.",
    );
  }
  for (const { id, kind, caption } of today.stickers) {
    if (kind !== "image") continue;
    const line = lineNow(id);
    const after = documentOf(line?.parentId ?? "").map(({ text }) => plainText(text));
    const from = documentOf(line?.parentId ?? "").findIndex((each) => each.id === id);
    const said = after.slice(Math.max(0, from)).join("");
    const same = line !== undefined && said.startsWith(withoutBreaks(caption));
    check.expect(same, spaceOf.get(`picture ${id}`) ?? "", caption, "This caption is different.");
  }
  return check.result;
}

function checkWhoSeesWhat({ today, ledger, received }: Against): CheckResult {
  const check = new Check("Everyone sees what they saw");
  const spaces = new Map(today.spaces.map((space) => [space.id, space]));
  const wordsFor = new Map(thingsIn(today).map(({ was, id, words }) => [`${was} ${id}`, words]));
  for (const [memberId, now] of received) {
    const ids = now.ids();
    for (const entry of ledger.entries) {
      if (!("into" in entry) || entry.spaceId === "") continue;
      const saw = seesToday(memberId, spaces.get(entry.spaceId));
      const sees = ids.has(entry.into);
      const words = wordsFor.get(`${entry.was} ${entry.id}`) ?? "";
      const problem = saw ? "someone who saw it" : "someone who can't see it today";
      const detail = `This ${entry.was} is ${saw ? "gone for" : "shown to"} ${problem}.`;
      check.expect(saw === sees, entry.spaceId, words, detail);
    }
    for (const space of today.spaces) {
      if (!seesToday(memberId, space)) continue;
      const same = sameSpace(space, now.items.get(space.id));
      check.expect(same, space.id, space.name ?? "", "This space isn't as it was.");
    }
  }
  return check.result;
}

function sameSpace(was: TodaysSpace, item: Item | undefined): boolean {
  const now = item?.space;
  if (!now) return false;
  const kinds = {
    inbox: SpaceKind.INBOX,
    personal: SpaceKind.ORDINARY,
    shared: SpaceKind.ORDINARY,
    budget: SpaceKind.BUDGET,
  };
  return (
    now.kind === kinds[was.kind] &&
    now.shared === (was.owner_id === null) &&
    (was.owner_id === null || now.ownerId === was.owner_id) &&
    now.archived === (was.archived !== 0) &&
    now.showDone === (was.show_done !== 0) &&
    (was.kind === "inbox" || now.colour === was.colour)
  );
}

function checkToday({ today, ledger, received, now }: Against): CheckResult {
  const check = new Check("Today matches");
  const spaces = new Map(today.spaces.map((space) => [space.id, space]));
  const ticks = new Map(
    today.completions.map((tick) => [`${tick.item_id} ${tick.occurrence}`, tick]),
  );
  const leftOut = new Set(
    ledger.entries.flatMap(({ was, id, fate }) =>
      was === "tick" && fate === "left out" ? [id] : [],
    ),
  );
  const items = new Map(today.items.map((item) => [item.id, item]));
  const isTask = ({ kind, paid_by_hand }: TodaysItem) => kind === "task" || paid_by_hand !== 0;
  const day = new Date(now).toISOString().slice(0, 10);
  for (const [memberId, store] of received) {
    const ticksNow = new Map(
      [...store.ticks.values()].map((tick) => [`${tick.itemId} ${tick.occurrence}`, tick]),
    );
    const tasks = today.items.filter(
      (item) => isTask(item) && seesToday(memberId, spaces.get(item.space_id)),
    );
    for (const task of tasks) {
      const { id, space_id, title, date, time, repeat } = task;
      const item = store.items.get(id);
      const due = `${date ?? ""}${date !== null && time !== null ? `T${time}` : ""}`;
      const tick = ticks.get(`${id} ${repeat === null ? "" : (date ?? "")}`);
      const occurrence = occurrenceOf(outwards(store, id), day, "UTC");
      const tickNow = ticksNow.get(`${id} ${occurrence}`);
      check.expect(item?.task === true, space_id, title, "It isn't a task any more.");
      check.expect((item?.when?.starts ?? "") === due, space_id, title, "Its date is different.");
      const same = tick?.id === tickNow?.id;
      const detail = tick ? "It was done, and isn't now." : "It wasn't done, and is now.";
      check.expect(same, space_id, title, detail);
    }
    for (const tick of today.completions) {
      const item = items.get(tick.item_id);
      if (!item || leftOut.has(tick.id) || !seesToday(memberId, spaces.get(item.space_id)))
        continue;
      const same = sameTick(tick, store.ticks.get(tick.id), item.repeat !== null);
      check.expect(same, item.space_id, item.title, "One of its ticks is different.");
    }
    const were = new Set(tasks.map(({ id }) => id));
    for (const item of store.items.values()) {
      if (!item.task || were.has(item.id)) continue;
      const spaceId = items.get(item.id)?.space_id ?? item.spaceId;
      check.fail(spaceId, item.title, "It wasn't a task, and is now.");
    }
  }
  return check.result;
}

function sameTick(was: TodaysCompletion, now: Tick | undefined, repeats: boolean): boolean {
  if (!now?.doneAt) return false;
  const sameDay = !repeats || was.occurrence === now.occurrence;
  const sameTime = timestampMs(now.doneAt) === was.done_at;
  return now.itemId === was.item_id && now.doneBy === was.done_by && sameTime && sameDay;
}

function* outwards(store: Received, itemId: string) {
  let at = store.items.get(itemId);
  while (at) {
    yield { item: seriesItemOf(at), history: historyOf(store, at.id) };
    at = store.items.get(at.parentId);
  }
}

function seriesItemOf({ task, when, repeat, repeatFrom }: Item): SeriesItem {
  return { task, when, repeat, repeatFrom };
}

function historyOf(store: Received, itemId: string): SeriesHistory {
  return { changed: store.occurrences.filter((occurrence) => occurrence.itemId === itemId) };
}

function checkCalendar({ today, ledger, received, now }: Against): CheckResult {
  const check = new Check("The calendar matches");
  const spaces = new Map(today.spaces.map((space) => [space.id, space]));
  const zones = new Map(today.calendars.map((each) => [each.space_id, each.time_zone]));
  const from = addMonths(`${new Date(now).toISOString().slice(0, 7)}-01`, -1);
  const readUntil = today.series.flatMap(({ made_until }) => made_until ?? []);
  const furthest = [...readUntil, Date.parse(`${addMonths(from, 18)}T00:00Z`)];
  const day = 24 * 60 * 60 * 1000;
  const to = new Date(Math.min(...furthest) - 3 * day).toISOString().slice(0, 10);
  const notes = new Set(
    ledger.notices.filter(({ kind }) => kind === "calendar page").map(({ id }) => id),
  );
  const wereEvents = new Set(
    today.items.filter(({ kind }) => kind === "event").map(({ id }) => id),
  );
  const seriesIds = new Set(today.items.flatMap(({ series_id }) => series_id ?? []));
  const spaceOf = new Map(
    today.items.flatMap(({ id, series_id, space_id }) => [
      [id, space_id] as const,
      [series_id ?? id, space_id] as const,
    ]),
  );
  for (const [memberId, store] of received) {
    const before = today.items
      .filter((item) => item.kind === "event" && seesToday(memberId, spaces.get(item.space_id)))
      .flatMap((event) => {
        const when = whenOfEvent(event, zones.get(event.space_id) ?? "UTC");
        const shown = when && shownIn(when, "UTC");
        if (!shown || !isWithin(shown, from, to)) return [];
        return [{ key: keyOf(event.title, shown), spaceId: event.space_id, title: event.title }];
      });
    const after = [...store.items.values()]
      .filter((item) => !notes.has(item.id) && (wereEvents.has(item.id) || seriesIds.has(item.id)))
      .flatMap((item) =>
        occurrencesBetween(seriesItemOf(item), historyOf(store, item.id), {
          ...{ from, to, timeZone: "UTC" },
        }).flatMap(({ when }) => {
          const shown = shownIn(when, "UTC");
          if (!isWithin(shown, from, to)) return [];
          const { title } = item;
          const spaceId = spaceOf.get(item.id) ?? item.spaceId;
          return [{ key: keyOf(title, shown), spaceId, title }];
        }),
      );
    const counts = new Map<string, number>();
    for (const { key } of after) counts.set(key, (counts.get(key) ?? 0) + 1);
    for (const { key, spaceId, title } of before) {
      const left = counts.get(key) ?? 0;
      const [starts = ""] = key.split(" ");
      check.expect(left > 0, spaceId, title, `It's missing on ${starts}.`);
      counts.set(key, left - 1);
    }
    for (const { key, spaceId, title } of after) {
      const left = counts.get(key) ?? 0;
      if (left <= 0) continue;
      const [starts = ""] = key.split(" ");
      check.fail(spaceId, title, `It wasn't there on ${starts}, and is now.`);
      counts.set(key, left - 1);
    }
  }
  return check.result;
}

type Shown = { starts: string; ends: string };

function isWithin({ starts }: Shown, from: string, to: string): boolean {
  return dayOf(starts) >= from && dayOf(starts) <= to;
}

function keyOf(title: string, { starts, ends }: Shown): string {
  return `${starts} ${ends || dayOf(starts)} ${title}`;
}

function wordsOf(markdown: string): string {
  return readBlockMarkdown(markdown)
    .runs.map(({ text }) => text)
    .join("");
}

function withoutBreaks(words: string): string {
  return words
    .split(/\r\n|\r|\n/)
    .filter((line) => line.trim() !== "")
    .join("");
}

function sameText(now: string | undefined, markdown: string): boolean {
  if (now === undefined) return false;
  const runs = readText(now).map(({ text, bold, italic }) => ({ text, bold, italic }));
  return (
    JSON.stringify(mergeRuns(runs)) === JSON.stringify(mergeRuns(readBlockMarkdown(markdown).runs))
  );
}
