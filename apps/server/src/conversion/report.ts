import { inkOfDrawing } from "../documents/ink";
import type { CheckResult } from "./check";
import { strokesOf } from "./ink-check";
import { inkPicture } from "./ink-picture";
import { keep, kept } from "./kept";
import type { Entry, Ledger, Notice, Was } from "./ledger";
import { seesToday, type TodaysHousehold, type TodaysSpace } from "./today";

/** What became of today's things of one kind, for one reason, and how many there are. */
export type Count = { was: Was; fate: Entry["fate"]; why: string; count: number };

/** What a conversion says once it's done: how each check went, how many things were moved, folded
 *  into others or left out, and what to look at before the switch. */
export type Report = {
  at: number;
  /** A hash of everything the conversion read of today's store, but for ink and pictures' files. */
  digestOfToday: string;
  checks: CheckResult[];
  counts: Count[];
  notices: Notice[];
  spaces: Pick<TodaysSpace, "id" | "kind" | "name" | "owner_id">[];
};

/** A report as one member may read it: with the words only of what they see, and how many more
 *  problems and notices there are about what they don't. */
export type ReportForMember = {
  at: number;
  checks: (Omit<CheckResult, "problems"> & {
    problems: { space: string; words: string; detail: string }[];
  })[];
  counts: Count[];
  notices: (Omit<Notice, "spaceId"> & { space: string })[];
  unseen: number;
};

const name = "conversion-report";

/** What a conversion of today's household did, from what became of each thing and how the checks
 *  went. */
export function reportOf(
  today: Pick<TodaysHousehold, "spaces">,
  { entries, notices }: Ledger,
  checks: CheckResult[],
  { at, digestOfToday }: Pick<Report, "at" | "digestOfToday">,
): Report {
  const alike = Map.groupBy(entries, (entry) => {
    const why = entry.fate === "folded" && entry.was === "event" ? datesOfOneItem : entry.why;
    return JSON.stringify([entry.was, entry.fate, why ?? ""]);
  });
  const counts = [...alike].map(([key, entries]) => {
    const [was, fate, why] = JSON.parse(key) as [Was, Entry["fate"], string];
    return { was, fate, why, count: entries.length };
  });
  const spaces = today.spaces.map(({ id, kind, name, owner_id }) => ({ id, kind, name, owner_id }));
  return { at, digestOfToday, checks, counts, notices, spaces };
}

/** Keeps the report of the last conversion that finished. */
export function keepReport(kv: SyncKvStorage, report: Report): void {
  keep(kv, name, report);
}

/** The report of the last conversion, or null when none finished. */
export function lastReport(kv: SyncKvStorage): Report | null {
  return kept<Report>(kv, name);
}

/** The last conversion's report as a member may read it, or null when none finished. */
export function reportFor(kv: SyncKvStorage, memberId: string): ReportForMember | null {
  const report = kept<Report>(kv, name);
  if (!report) return null;
  const spaces = new Map(
    report.spaces
      .filter((space) => seesToday(memberId, space))
      .map(({ id, kind, name }) => [id, name ?? unnamed[kind] ?? ""]),
  );
  const { at, counts } = report;
  let unseen = 0;
  const seen = <About extends { spaceId: string }>(all: About[]) =>
    all.flatMap(({ spaceId, ...about }) => {
      const space = spaceId === "" ? "" : spaces.get(spaceId);
      if (space !== undefined) return [{ ...about, space }];
      unseen += 1;
      return [];
    });
  const checks = report.checks.map((check) => ({ ...check, problems: seen(check.problems) }));
  return { at, checks, counts, notices: seen(report.notices), unseen };
}

/** A drawing a member sees as an SVG picture, or null for any other. */
export function drawingPicture(sql: SqlStorage, memberId: string, id: string): string | null {
  const ink = inkOfDrawing(sql, memberId, id);
  const [drawing] = ink.drawings;
  return drawing ? inkPicture(drawing, strokesOf(ink, id)) : null;
}

const datesOfOneItem = "It's a date of one repeating item.";

const unnamed: Partial<Record<TodaysSpace["kind"], string>> = { inbox: "Inbox", budget: "Budget" };
