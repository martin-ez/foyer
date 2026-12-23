import { newId } from "@foyer/shared";
import { pictureFile } from "../documents/pictures";
import { hashSecret } from "../secrets";
import { Check, type CheckName, type CheckResult, checkNames } from "./check";
import { checkRows } from "./checks";
import { type Converted, convert } from "./convert";
import type { SeriesInGoogle } from "./google-series";
import { checkInk, sameBytes } from "./ink-check";
import { forget, keep, kept } from "./kept";
import { keepReport, lastReport, reportOf } from "./report";
import type { NewDrawing } from "./rows";
import type { TodaysHousehold, TodaysPicture, TodaysSeries, TodaysStroke } from "./today";
import { writeInk, writePicture, writeRows } from "./write";

/** Today's household, as a conversion reads it. It changes nothing there. */
export type TodaysStore = {
  readToday(): Promise<TodaysHousehold>;
  readSeries(series: TodaysSeries[]): Promise<SeriesInGoogle[]>;
  readStrokes(pageId: string): Promise<TodaysStroke[]>;
  readPicture(imageId: string): Promise<TodaysPicture | null>;
};

/** What a step of a conversion did: what it's doing and how much of it is left, or how each check
 *  went once it's done, or why it can't go on. */
export type Step =
  | { doing: Doing; left: number }
  | { done: true; checks: { name: CheckName; passed: boolean }[] }
  | { problem: string };

type Doing =
  | "series"
  | "rows"
  | "ink"
  | "pictures"
  | "checks"
  | "checking pictures"
  | "checking ink";

type Progress = {
  doing: Doing;
  digestOfToday: string;
  calendarSpaceId: string;
  alreadyDone: number;
  replacedNewStore: boolean;
};

const names = {
  progress: "conversion/progress",
  series: "conversion/series",
  drawings: "conversion/drawings",
  pictures: "conversion/pictures",
  checks: "conversion/checks",
};

const pagesInStep = 5;
const picturesInStep = 5;

/** Turns today's household into the new store, in steps small enough for the household to take one
 *  at a time, then checks what came of it. It can start again at any time, from the beginning. */
export class Conversion {
  readonly #storage: DurableObjectStorage;
  readonly #todays: () => TodaysStore;
  readonly #replacing: () => void;
  #stepping = false;

  /** `replacing` is called just before the new store's rows are replaced. */
  constructor(storage: DurableObjectStorage, todays: () => TodaysStore, replacing: () => void) {
    this.#storage = storage;
    this.#todays = todays;
    this.#replacing = replacing;
  }

  /** Whether the new store is only partly converted, so nobody can use it yet. */
  isUnfinished(): boolean {
    return this.#progress()?.replacedNewStore === true;
  }

  /** Why the household can't switch to the new store yet, or null when it can: the last conversion
   *  finished, passed every check, and read today's store as it is now. */
  async whyNotReady(): Promise<string | null> {
    if (this.#progress()) return "The last conversion didn't finish. Convert again.";
    const report = lastReport(this.#storage.kv);
    if (!report) return "Nothing has been converted yet.";
    const failed = report.checks.filter(({ wrong }) => wrong > 0).length;
    if (failed > 0) return `${failed} of the conversion's ${report.checks.length} checks failed.`;
    const digest = await digestOf(await this.#todays().readToday());
    if (digest === report.digestOfToday) return null;
    return "Today's Foyer changed since it was converted. Convert it again.";
  }

  /** Starts a conversion, forgetting any that didn't finish. `calendarSpace` names the shared space
   *  that what's on calendar pages goes in, or is empty for the first one. */
  async start(calendarSpace: string): Promise<Step> {
    return this.#alone(async () => {
      const today = await this.#todays().readToday();
      const space = today.spaces.find(
        ({ kind, name }) => kind === "shared" && name === calendarSpace,
      );
      if (calendarSpace !== "" && !space)
        return { problem: "There's no shared space by that name." };
      const { kv } = this.#storage;
      const replacedNewStore = this.isUnfinished();
      const digestOfToday = await digestOf(today);
      this.#storage.transactionSync(() => {
        for (const name of Object.values(names)) forget(kv, name);
        const progress = {
          digestOfToday,
          calendarSpaceId: space?.id ?? "",
          alreadyDone: 0,
          replacedNewStore,
        };
        keep(kv, names.progress, { ...progress, doing: "series" } satisfies Progress);
      });
      return { doing: "series", left: seriesToRead(today).length };
    });
  }

  /** Takes the next step of the conversion that was started, or says again how the last one went when
   *  it's done, for a script that missed the answer. */
  async step(): Promise<Step> {
    return this.#alone(async () => {
      const progress = this.#progress();
      if (!progress) return this.#alreadyDone() ?? { problem: "No conversion was started." };
      switch (progress.doing) {
        case "series":
          return this.#readSeries(progress);
        case "rows":
          return this.#writeRows(progress);
        case "ink":
          return this.#copyInk(progress);
        case "pictures":
          return this.#copyPictures(progress);
        case "checks":
          return this.#check(progress);
        case "checking pictures":
          return this.#checkPictures(progress);
        case "checking ink":
          return this.#checkInk(progress);
      }
    });
  }

  async #readSeries(progress: Progress): Promise<Step> {
    const today = await this.#sameAsBefore(progress);
    if ("problem" in today) return today;
    const read = kept<SeriesInGoogle[]>(this.#storage.kv, names.series) ?? [];
    const known = new Set(read.map(({ seriesId }) => seriesId));
    const left = seriesToRead(today).filter(({ series_id }) => !known.has(series_id));
    const [first] = left;
    if (!first) return this.#go(progress, "rows", 1);
    const found = await this.#todays().readSeries(left);
    const next =
      found.length > 0 ? found : [{ seriesId: first.series_id, unread: "It has too many dates." }];
    keep(this.#storage.kv, names.series, [...read, ...next]);
    return { doing: "series", left: left.length - next.length };
  }

  async #writeRows(progress: Progress): Promise<Step> {
    const today = await this.#sameAsBefore(progress);
    if ("problem" in today) return today;
    const { rows } = await this.#convert(today, progress);
    const pictures = rows.lines.flatMap(({ picture_id }) => picture_id ?? []);
    const { sql, kv } = this.#storage;
    this.#replacing();
    this.#storage.transactionSync(() => {
      writeRows(sql, rows, newId());
      keep(kv, names.drawings, rows.drawings);
      keep(kv, names.pictures, pictures);
      this.#go({ ...progress, replacedNewStore: true }, "ink", rows.drawings.length);
    });
    return { doing: "ink", left: rows.drawings.length };
  }

  async #copyInk(progress: Progress): Promise<Step> {
    const drawings = kept<NewDrawing[]>(this.#storage.kv, names.drawings) ?? [];
    const now = drawings.slice(progress.alreadyDone, progress.alreadyDone + pagesInStep);
    const todays = this.#todays();
    for (const drawing of now) {
      const strokes = await todays.readStrokes(drawing.page_id);
      this.#storage.transactionSync(() => {
        writeInk(this.#storage.sql, drawing, strokes);
        progress.alreadyDone += 1;
        keep(this.#storage.kv, names.progress, progress);
      });
    }
    if (progress.alreadyDone < drawings.length)
      return { doing: "ink", left: drawings.length - progress.alreadyDone };
    return this.#go(progress, "pictures", this.#pictures().length);
  }

  async #copyPictures(progress: Progress): Promise<Step> {
    const pictures = this.#pictures();
    const todays = this.#todays();
    for (const id of pictures.slice(progress.alreadyDone, progress.alreadyDone + picturesInStep)) {
      const files = await todays.readPicture(id);
      this.#storage.transactionSync(() => {
        if (files) writePicture(this.#storage.sql, id, files);
        progress.alreadyDone += 1;
        keep(this.#storage.kv, names.progress, progress);
      });
    }
    const left = pictures.length - progress.alreadyDone;
    return left > 0 ? { doing: "pictures", left } : this.#go(progress, "checks", 1);
  }

  async #check(progress: Progress): Promise<Step> {
    const today = await this.#sameAsBefore(progress);
    if ("problem" in today) return today;
    const { ledger } = await this.#convert(today, progress);
    const checks = checkRows({ today, ledger, sql: this.#storage.sql, now: Date.now() });
    keep(this.#storage.kv, names.checks, checks);
    return this.#go(progress, "checking pictures", this.#pictures().length);
  }

  async #checkPictures(progress: Progress): Promise<Step> {
    const { sql } = this.#storage;
    const pictures = this.#pictures();
    const check = this.#checkNamed("The pictures match");
    const todays = this.#todays();
    for (const id of pictures.slice(progress.alreadyDone, progress.alreadyDone + picturesInStep)) {
      const was = await todays.readPicture(id);
      const [shown] = sql
        .exec<{ space_id: string; text: string; member_id: string }>(
          `SELECT lines.space_id, lines.text, members.id AS member_id
           FROM lines JOIN spaces ON spaces.item_id = lines.space_id
             JOIN members ON spaces.shared = 1 OR spaces.owner_id = members.id
           WHERE lines.picture_id = ? LIMIT 1`,
          id,
        )
        .toArray();
      const { space_id = "", text = "", member_id = "" } = shown ?? {};
      for (const file of ["picture", "thumbnail"] as const) {
        const now = pictureFile(sql, member_id, id, file);
        const same = was ? now !== null && sameBytes(new Uint8Array(was[file]), now) : now === null;
        check.expect(same, space_id, text, `This picture's ${file} is different.`);
      }
    }
    progress.alreadyDone += picturesInStep;
    this.#keepCheck(check);
    const left = pictures.length - progress.alreadyDone;
    if (left <= 0) return this.#go(progress, "checking ink", this.#drawings().length);
    keep(this.#storage.kv, names.progress, progress);
    return { doing: "checking pictures", left };
  }

  async #checkInk(progress: Progress): Promise<Step> {
    const { sql } = this.#storage;
    const drawings = this.#drawings();
    const today = await this.#sameAsBefore(progress);
    if ("problem" in today) return today;
    const pages = new Map(today.pages.map((page) => [page.id, page]));
    const titles = new Map(today.items.map(({ id, title }) => [id, title]));
    const check = this.#checkNamed("The ink matches");
    const todays = this.#todays();
    for (const drawing of drawings.slice(
      progress.alreadyDone,
      progress.alreadyDone + pagesInStep,
    )) {
      const page = pages.get(drawing.page_id);
      if (!page) continue;
      const strokes = await todays.readStrokes(page.id);
      const { owner_id } = today.spaces.find(({ id }) => id === drawing.space_id) ?? {};
      const memberId = owner_id ?? today.members[0]?.id ?? "";
      const title = titles.get(page.item_id ?? "") ?? "";
      checkInk(check, { page, strokes, drawing, title, sql, memberId });
    }
    progress.alreadyDone += pagesInStep;
    this.#keepCheck(check);
    const left = drawings.length - progress.alreadyDone;
    if (left > 0) {
      keep(this.#storage.kv, names.progress, progress);
      return { doing: "checking ink", left };
    }
    return this.#finish(today, progress);
  }

  async #finish(today: TodaysHousehold, progress: Progress): Promise<Step> {
    const { kv } = this.#storage;
    const converted = await this.#convert(today, progress);
    const found = kept<CheckResult[]>(kv, names.checks) ?? [];
    const checks = checkNames.map(
      (name) => found.find((check) => check.name === name) ?? new Check(name).result,
    );
    this.#storage.transactionSync(() => {
      const read = { at: Date.now(), digestOfToday: progress.digestOfToday };
      keepReport(kv, reportOf(today, converted.ledger, checks, read));
      for (const name of Object.values(names)) forget(kv, name);
    });
    return doneWith(checks);
  }

  #alreadyDone(): Step | null {
    const report = lastReport(this.#storage.kv);
    return report && doneWith(report.checks);
  }

  #convert(today: TodaysHousehold, { calendarSpaceId }: Progress): Promise<Converted> {
    const series = kept<SeriesInGoogle[]>(this.#storage.kv, names.series) ?? [];
    return convert(today, { series, calendarSpaceId });
  }

  async #sameAsBefore({ digestOfToday }: Progress): Promise<TodaysHousehold | { problem: string }> {
    const today = await this.#todays().readToday();
    if ((await digestOf(today)) === digestOfToday) return today;
    return { problem: "Today's Foyer changed while it was being converted. Convert it again." };
  }

  #progress(): Progress | null {
    return kept<Progress>(this.#storage.kv, names.progress);
  }

  #go(progress: Progress, doing: Doing, left: number): Step {
    keep(this.#storage.kv, names.progress, { ...progress, doing, alreadyDone: 0 });
    return { doing, left };
  }

  #pictures(): string[] {
    return kept<string[]>(this.#storage.kv, names.pictures) ?? [];
  }

  #drawings(): NewDrawing[] {
    return kept<NewDrawing[]>(this.#storage.kv, names.drawings) ?? [];
  }

  #checkNamed(name: CheckName): Check {
    const checks = kept<CheckResult[]>(this.#storage.kv, names.checks) ?? [];
    return new Check(
      name,
      checks.find((check) => check.name === name),
    );
  }

  #keepCheck({ result }: Check): void {
    const { kv } = this.#storage;
    const others = (kept<CheckResult[]>(kv, names.checks) ?? []).filter(
      ({ name }) => name !== result.name,
    );
    keep(kv, names.checks, [...others, result]);
  }

  async #alone(step: () => Promise<Step>): Promise<Step> {
    if (this.#stepping) return { problem: "Another conversion is running." };
    this.#stepping = true;
    try {
      return await step();
    } finally {
      this.#stepping = false;
    }
  }
}

function doneWith(checks: CheckResult[]): Step {
  return { done: true, checks: checks.map(({ name, wrong }) => ({ name, passed: wrong === 0 })) };
}

function seriesToRead({ items, series }: TodaysHousehold): TodaysSeries[] {
  const shown = new Set(items.map(({ series_id }) => series_id));
  return series.filter(({ series_id, made_until }) => made_until !== null && shown.has(series_id));
}

function digestOf(today: TodaysHousehold): Promise<string> {
  return hashSecret(JSON.stringify(today));
}
