import { SearchSource } from "@foyer/shared/gen/foyer/search/v1/search_pb";
import { sha256, toBase64Url } from "../../secrets";
import { finds, first, inJson, insert } from "../act";
import { everydaySearches } from "./everyday";
import { type Models, meaningModel, pickingModel, Refused, Unreadable } from "./models";
import { pageOf } from "./pages";
import { type Piece, piecesOf } from "./pieces";
import { unitsTaken } from "./units";

const minute = 60 * 1000;
const hour = 60 * minute;
const day = 24 * hour;

/** When what's in the household is indexed for search. */
export const indexing = {
  /** How long the words of a document stay the same before they're indexed, and how long after a
   *  picture is added it is. */
  settlesIn: hour,
  /** How long after the first change the words are indexed even if they never settle. */
  waitsAtMost: day,
  /** How long until it's tried again after the free units are used up. */
  retriesRefusedIn: hour,
  /** How long until it's tried again after anything else goes wrong. */
  retriesFailedIn: 15 * minute,
  /** How many of the 10,000 free units a day it leaves for searches. */
  stopsAt: 8_000,
} as const;

const perRun = { documents: 50, texts: 100, pictures: 8 };

const madeWith = `${meaningModel} ${pickingModel}`;

const keys = {
  madeWith: "search-made-with",
  usual: "search-usual-meaning",
  pausedUntil: "search-paused-until",
};

type Usual = { model: string; meaning: ArrayBuffer };

type Waiting = { item_id: string; first_at: number; last_at: number; words_at: number };

type Printed = Piece & { fingerprint: string };

type PictureLine = { id: string; picture_id: string };

/** Keeps what everything in the household means, so that a search can compare with it: words once
 *  they settle, and pictures once. Works a step at each run of the household's alarm. */
export class SearchIndex {
  readonly #storage: DurableObjectStorage;
  readonly #sql: SqlStorage;
  readonly #models: Models;

  constructor(storage: DurableObjectStorage, models: Models) {
    this.#storage = storage;
    this.#sql = storage.sql;
    this.#models = models;
  }

  /** What searches have in common, or null until the first run has worked it out. */
  get usualMeaning(): Float32Array | null {
    const usual = this.#storage.kv.get<Usual>(keys.usual);
    return usual?.model === meaningModel ? new Float32Array(usual.meaning) : null;
  }

  /** Has everything indexed again, as after the household is restored from a copy. */
  startAgain(): void {
    const { kv } = this.#storage;
    this.#sql.exec("DELETE FROM search_waiting");
    kv.delete(keys.madeWith);
    kv.delete(keys.pausedUntil);
  }

  /** Notes what changed since it was last called, and says when to run next, or null when there's
   *  nothing to index. */
  nextAt(): number | null {
    const now = Date.now();
    this.#noteChanges(now);
    const pausedUntil = this.#storage.kv.get<number>(keys.pausedUntil) ?? 0;
    if (pausedUntil > now) {
      return finds(this.#sql, "SELECT 1 FROM search_waiting") ? pausedUntil : null;
    }
    return (
      first<{ at: number | null }>(
        this.#sql,
        `SELECT min(words_at, coalesce(pictures_at, words_at)) AS at FROM (${dueTimes})
       ORDER BY at LIMIT 1`,
        ...dueTimesValues,
      )?.at ?? null
    );
  }

  /** Indexes some of what's due, if anything is. When a model refuses or fails, everything waits
   *  for a while. */
  async run(): Promise<void> {
    const now = Date.now();
    const at = this.nextAt();
    if (at === null || at > now) return;
    if (unitsTaken(this.#sql, now) >= indexing.stopsAt)
      return this.#pause(indexing.retriesRefusedIn);
    try {
      await this.#learnUsualMeaning();
      await this.#indexDue(now);
    } catch (error) {
      if (error instanceof Refused) return this.#pause(indexing.retriesRefusedIn);
      console.error(`Indexing for search failed: ${error}`);
      this.#pause(indexing.retriesFailedIn);
    }
  }

  #pause(time: number): void {
    this.#storage.kv.put(keys.pausedUntil, Date.now() + time);
  }

  #noteChanges(now: number): void {
    const { kv } = this.#storage;
    if (kv.get(keys.madeWith) !== madeWith) {
      this.#sql.exec(
        `INSERT INTO search_waiting (item_id, first_at, last_at)
         SELECT id, 0, 0 FROM items WHERE deleted_at IS NULL ON CONFLICT DO NOTHING`,
      );
      kv.put(keys.madeWith, madeWith);
    }
    this.#sql.exec(
      `UPDATE search_waiting SET first_at = coalesce(first_at, ?1), last_at = ?1
       WHERE last_at IS NULL`,
      now,
    );
  }

  async #learnUsualMeaning(): Promise<void> {
    if (this.usualMeaning) return;
    const meanings = await this.#models.meaningsOfSearches(everydaySearches);
    const usual = new Float32Array(meanings[0]?.length ?? 0);
    for (const meaning of meanings) {
      meaning.forEach((value, index) => {
        usual[index] = (usual[index] ?? 0) + value / meanings.length;
      });
    }
    const kept: Usual = { model: meaningModel, meaning: usual.buffer };
    this.#storage.kv.put(keys.usual, kept);
  }

  async #indexDue(now: number): Promise<void> {
    const due = this.#sql
      .exec<Waiting>(
        `SELECT item_id, first_at, last_at, words_at FROM (${dueTimes})
         WHERE min(words_at, coalesce(pictures_at, words_at)) <= ?
         ORDER BY min(words_at, coalesce(pictures_at, words_at)) LIMIT ${perRun.documents}`,
        ...dueTimesValues,
        now,
      )
      .toArray();
    const settled = await this.#indexWords(due.filter(({ words_at }) => words_at <= now));
    const early = due.filter(({ words_at }) => words_at > now);
    const documents = [...settled, ...early].map(({ item_id }) => item_id);
    try {
      await this.#indexPictures(documents, now);
    } finally {
      for (const each of settled) this.#settle(each, now);
    }
  }

  async #indexWords(due: readonly Waiting[]): Promise<Waiting[]> {
    const read: { waiting: Waiting; pieces: Printed[] }[] = [];
    const asked = new Map<string, Piece>();
    for (const waiting of due) {
      if (asked.size >= perRun.texts) break;
      const page = pageOf(this.#sql, waiting.item_id);
      if (!page) {
        this.#sql.exec("DELETE FROM search_waiting WHERE item_id = ?", waiting.item_id);
        continue;
      }
      const pieces = await Promise.all(piecesOf(page).map(printed));
      read.push({ waiting, pieces });
      const known = this.#knownAmong(pieces);
      for (const piece of pieces) {
        if (!known.has(piece.fingerprint)) asked.set(piece.fingerprint, piece);
      }
    }
    const meanings = await this.#ask(asked);
    for (const { waiting, pieces } of read) {
      this.#storage.transactionSync(() => this.#keepWords(waiting.item_id, pieces, meanings));
    }
    return read.map(({ waiting }) => waiting);
  }

  async #ask(asked: ReadonlyMap<string, Piece>): Promise<Map<string, Float32Array>> {
    const meanings = new Map<string, Float32Array>();
    const pieces = [...asked];
    for (let start = 0; start < pieces.length; start += perRun.texts) {
      const some = pieces.slice(start, start + perRun.texts);
      const answers = await this.#models.meaningsOf(some.map(([, piece]) => piece));
      some.forEach(([fingerprint], index) => {
        const meaning = answers[index];
        if (meaning) meanings.set(fingerprint, meaning);
      });
    }
    return meanings;
  }

  #knownAmong(pieces: readonly Printed[]): Map<string, ArrayBuffer> {
    const known = this.#sql.exec<{ fingerprint: string; vector: ArrayBuffer }>(
      `SELECT fingerprint, vector FROM search_pieces
       WHERE model = ? AND source = ${SearchSource.WORDS} AND fingerprint ${inJson}`,
      meaningModel,
      JSON.stringify(pieces.map(({ fingerprint }) => fingerprint)),
    );
    return new Map([...known].map(({ fingerprint, vector }) => [fingerprint, vector]));
  }

  #keepWords(
    itemId: string,
    pieces: readonly Printed[],
    meanings: ReadonlyMap<string, Float32Array>,
  ): void {
    if (!finds(this.#sql, "SELECT 1 FROM items WHERE id = ?", itemId)) return;
    const known = this.#knownAmong(pieces);
    const placeOf = (lineId: string, fingerprint: string) => `${lineId} ${fingerprint}`;
    const wanted = new Map(pieces.map((each) => [placeOf(each.lineId, each.fingerprint), each]));
    const kept = this.#sql
      .exec<{ line_id: string; fingerprint: string; model: string }>(
        `SELECT line_id, fingerprint, model FROM search_pieces
         WHERE item_id = ? AND source = ${SearchSource.WORDS}`,
        itemId,
      )
      .toArray();
    for (const { line_id, fingerprint, model } of kept) {
      const place = placeOf(line_id, fingerprint);
      if (model === meaningModel && wanted.delete(place)) continue;
      this.#sql.exec(
        `DELETE FROM search_pieces
         WHERE item_id = ? AND line_id = ? AND source = ${SearchSource.WORDS} AND fingerprint = ?`,
        itemId,
        line_id,
        fingerprint,
      );
    }
    for (const { lineId, fingerprint } of wanted.values()) {
      const vector = known.get(fingerprint) ?? meanings.get(fingerprint)?.buffer;
      if (!vector) continue;
      insert(this.#sql, "search_pieces", {
        item_id: itemId,
        line_id: lineId,
        source: SearchSource.WORDS,
        fingerprint,
        model: meaningModel,
        vector: vector as ArrayBuffer,
      });
    }
  }

  async #indexPictures(itemIds: readonly string[], now: number): Promise<void> {
    const pictures = this.#picturesWaiting(itemIds, now - indexing.settlesIn);
    const done = await Promise.allSettled(
      pictures.slice(0, perRun.pictures).map((picture) => this.#indexPicture(picture)),
    );
    const failed = done.filter((each) => each.status === "rejected").map(({ reason }) => reason);
    if (failed.length > 0) throw failed.find((why) => why instanceof Refused) ?? failed[0];
  }

  #picturesWaiting(itemIds: readonly string[], addedBy: number): PictureLine[] {
    return this.#sql
      .exec<PictureLine>(
        `SELECT lines.id, lines.picture_id FROM lines
         JOIN pictures ON pictures.id = lines.picture_id
         WHERE lines.parent_id ${inJson} AND ${isPictureWaiting} AND pictures.uploaded_at <= ?
         ORDER BY pictures.uploaded_at LIMIT ${perRun.pictures + 1}`,
        JSON.stringify(itemIds),
        meaningModel,
        pickingModel,
        addedBy,
      )
      .toArray();
  }

  async #indexPicture({ id, picture_id }: PictureLine): Promise<void> {
    if (this.#keepKnownPicture(id, picture_id)) return;
    const files = first<{ picture: ArrayBuffer; thumbnail: ArrayBuffer }>(
      this.#sql,
      "SELECT picture, thumbnail FROM pictures WHERE id = ?",
      picture_id,
    );
    if (!files) return;
    const meaning = await orNull(this.#models.meaningOfPicture(new Uint8Array(files.thumbnail)));
    this.#keepPicture(id, picture_id, (meaning?.buffer ?? new ArrayBuffer(0)) as ArrayBuffer);
    const description = await orNull(this.#models.describe(new Uint8Array(files.picture)));
    this.#sql.exec(
      `UPDATE search_pieces SET description = ?, described_by = ?
       WHERE line_id = ? AND source = ${SearchSource.PICTURE} AND fingerprint = ?`,
      description ?? "",
      pickingModel,
      id,
      picture_id,
    );
  }

  #keepPicture(lineId: string, pictureId: string, vector: ArrayBuffer): void {
    this.#sql.exec(
      `INSERT INTO search_pieces (item_id, line_id, source, fingerprint, model, vector)
       SELECT parent_id, id, ${SearchSource.PICTURE}, picture_id, ?, ? FROM lines
       WHERE id = ? AND picture_id = ?
       ON CONFLICT DO UPDATE SET model = excluded.model, vector = excluded.vector`,
      meaningModel,
      vector,
      lineId,
      pictureId,
    );
  }

  #keepKnownPicture(lineId: string, pictureId: string): boolean {
    return (
      this.#sql
        .exec(
          `INSERT OR REPLACE INTO search_pieces
           SELECT lines.parent_id, lines.id, known.source, known.fingerprint, known.model,
             known.vector, known.description, known.described_by
           FROM search_pieces AS known JOIN lines ON lines.id = ?
           WHERE known.fingerprint = ? AND known.source = ${SearchSource.PICTURE}
             AND known.model = ? AND known.described_by = ? LIMIT 1 RETURNING line_id`,
          lineId,
          pictureId,
          meaningModel,
          pickingModel,
        )
        .toArray().length > 0
    );
  }

  #settle({ item_id, first_at, last_at }: Waiting, now: number): void {
    if (this.#picturesWaiting([item_id], now - indexing.settlesIn).length > 0) return;
    if (this.#picturesWaiting([item_id], now).length === 0) {
      this.#sql.exec(
        "DELETE FROM search_waiting WHERE item_id = ? AND first_at = ? AND last_at = ?",
        item_id,
        first_at,
        last_at,
      );
    }
    this.#sql.exec("UPDATE search_waiting SET first_at = last_at WHERE item_id = ?", item_id);
  }
}

const isPictureWaiting = `lines.picture_id IS NOT NULL AND lines.deleted_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM search_pieces WHERE line_id = lines.id AND line_id != ''
      AND source = ${SearchSource.PICTURE} AND model = ? AND described_by = ?
  )`;

const dueTimes = `SELECT item_id, first_at, last_at,
    min(last_at + ${indexing.settlesIn}, first_at + ${indexing.waitsAtMost}) AS words_at,
    (SELECT min(pictures.uploaded_at) + ${indexing.settlesIn} FROM lines
     JOIN pictures ON pictures.id = lines.picture_id
     WHERE lines.parent_id = search_waiting.item_id AND ${isPictureWaiting}) AS pictures_at
  FROM search_waiting`;

const dueTimesValues = [meaningModel, pickingModel];

async function printed(piece: Piece): Promise<Printed> {
  const print = await sha256(JSON.stringify([piece.title, piece.words]));
  return { ...piece, fingerprint: toBase64Url(print) };
}

async function orNull<Value>(asked: Promise<Value>): Promise<Value | null> {
  try {
    return await asked;
  } catch (error) {
    if (error instanceof Unreadable) return null;
    throw error;
  }
}
