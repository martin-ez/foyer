import { limitsLiftAt } from "@foyer/shared";
import { first } from "../act";
import { utcDay } from "../days";
import { latestSeq } from "../rows";
import { nextSeq } from "../spaces";
import { allDone, BackgroundWork, indexing, orNull } from "./background";
import type { Models } from "./models";

/** The most pictures whose words are read in a day, by UTC. One takes 3 to 5 of the free units, and
 *  a page full of words about 25, so a full day leaves enough for searches. */
export const mostReadInADay = 200;

const perRun = 8;

const readTodayKey = "search-pictures-read";

const waiting = `FROM lines JOIN pictures ON pictures.id = lines.picture_id
  WHERE lines.picture_id IS NOT NULL AND lines.words IS NULL AND lines.deleted_at IS NULL`;

/** Reads the words in the household's pictures, each once, an hour after it's added, and keeps them
 *  on the lines that show it. Works a step at each run of the household's alarm. */
export class PictureReader {
  readonly #storage: DurableObjectStorage;
  readonly #sql: SqlStorage;
  readonly #models: Models;
  readonly #sendChanges: (after: number) => void;
  readonly #work: BackgroundWork;

  /** `sendChanges` tells devices what changed after a change with a number. */
  constructor(storage: DurableObjectStorage, models: Models, sendChanges: (after: number) => void) {
    this.#storage = storage;
    this.#sql = storage.sql;
    this.#models = models;
    this.#sendChanges = sendChanges;
    this.#work = new BackgroundWork(storage, "search-reading");
  }

  /** How many pictures were read today, by UTC, which count towards `mostReadInADay`. */
  readToday(now: number): number {
    const read = this.#storage.kv.get<ReadToday>(readTodayKey);
    return read?.day === utcDay(now) ? read.pictures : 0;
  }

  /** When to run next, or null when every picture is read. */
  nextAt(): number | null {
    const now = Date.now();
    const added = first<{ at: number | null }>(
      this.#sql,
      `SELECT min(pictures.uploaded_at) AS at ${waiting}`,
    )?.at;
    if (added == null) return null;
    const allowedAt = this.readToday(now) < mostReadInADay ? 0 : limitsLiftAt(now);
    return Math.max(added + indexing.settlesIn, this.#work.pausedUntil, allowedAt);
  }

  /** Reads some of the pictures that are due, if any are. When a model refuses or fails, they wait
   *  for a while. */
  async run(): Promise<void> {
    const now = Date.now();
    const at = this.nextAt();
    if (at === null || at > now) return;
    const due = this.#sql
      .exec<{ id: string }>(
        `SELECT DISTINCT pictures.id ${waiting} AND pictures.uploaded_at <= ?
         ORDER BY pictures.uploaded_at LIMIT ?`,
        now - indexing.settlesIn,
        Math.min(perRun, mostReadInADay - this.readToday(now)),
      )
      .toArray();
    await this.#work.run(() => allDone(due.map(({ id }) => this.#read(id))));
  }

  async #read(pictureId: string): Promise<void> {
    const known = first<{ words: string }>(
      this.#sql,
      "SELECT words FROM lines WHERE picture_id = ? AND words IS NOT NULL",
      pictureId,
    );
    if (known) return this.#keep(pictureId, known.words);
    const file = first<{ picture: ArrayBuffer }>(
      this.#sql,
      "SELECT picture FROM pictures WHERE id = ?",
      pictureId,
    );
    if (!file) return;
    const words = await orNull(this.#models.read(new Uint8Array(file.picture)));
    this.#count(Date.now());
    this.#keep(pictureId, words ?? "");
  }

  #count(now: number): void {
    const read: ReadToday = { day: utcDay(now), pictures: this.readToday(now) + 1 };
    this.#storage.kv.put(readTodayKey, read);
  }

  #keep(pictureId: string, words: string): void {
    const before = latestSeq(this.#sql);
    this.#storage.transactionSync(() => {
      this.#sql.exec(
        `UPDATE lines SET words = ?, seq = coalesce(?, seq)
         WHERE picture_id = ? AND words IS NULL AND deleted_at IS NULL`,
        words,
        words === "" ? null : nextSeq(this.#sql),
        pictureId,
      );
    });
    this.#sendChanges(before);
  }
}

type ReadToday = { day: string; pictures: number };
