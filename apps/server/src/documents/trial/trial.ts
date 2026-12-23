import { first, insert } from "../act";
import { everydaySearches } from "./everyday";
import { meaningOfPicture, meaningsOf, wordsIn } from "./model";
import { hashOf, type Page, pagesOf, piecesOf, type Split, splits } from "./pages";
import { placeOf, wordRank } from "./ranking";

type Kind = "photo" | "drawing";
type Size = 768 | 256;
type File = "thumbnail" | "picture";

const sizes: Size[] = [768, 256];
const files: File[] = ["thumbnail", "picture"];
const usual = { split: "section" as Split, size: 256 as Size, file: "thumbnail" as File };
const atOnce = 100;
const lessUsual = 0.8;

type Shown = {
  id: string;
  kind: Kind | "own";
  page_id: string;
  line_id: string;
  thumbnail_units: number;
  picture_units: number;
  words: string | null;
  small_words: string | null;
  read_units: number;
  small_read_units: number;
  verdict: string | null;
};

type SearchRow = { id: number; typed: string; right: string; vector: ArrayBuffer };

type Candidate = {
  key: string;
  title: string;
  where: string;
  lineId: string;
  said: string;
  image: string;
  type: "page" | Kind;
  words: Score;
  picture: Score;
  rank: number | null;
  done: boolean;
  archived: boolean;
};

type Score = { plain: number; usual: number };

const none: Score = { plain: -1, usual: 0 };

function closer({ plain, usual }: Score): number {
  return plain - lessUsual * usual;
}

/** A throwaway trial of search by meaning, for one member, over what they can see. */
export class Trial {
  readonly #sql: SqlStorage;
  readonly #memberId: string;

  constructor(sql: SqlStorage, memberId: string) {
    this.#sql = sql;
    this.#memberId = memberId;
    sql.exec(`
      CREATE TABLE IF NOT EXISTS trial_pieces (member_id TEXT, key TEXT, vector BLOB, units REAL,
        PRIMARY KEY (member_id, key)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS trial_pictures (member_id TEXT, id TEXT, kind TEXT, page_id TEXT,
        line_id TEXT, thumbnail TEXT, picture TEXT, thumbnail_vector BLOB, picture_vector BLOB,
        thumbnail_units REAL, picture_units REAL, words TEXT, small_words TEXT,
        read_units REAL DEFAULT 0, small_read_units REAL DEFAULT 0, verdict TEXT,
        PRIMARY KEY (member_id, id)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS trial_searches (id INTEGER PRIMARY KEY, member_id TEXT,
        typed TEXT, right TEXT, vector BLOB);
      CREATE TABLE IF NOT EXISTS trial_usual (size INTEGER PRIMARY KEY, vector BLOB);
      CREATE TABLE IF NOT EXISTS trial_times (id INTEGER PRIMARY KEY, size INTEGER, vector BLOB);`);
  }

  /** Does what the page asks. */
  async act(asked: { act: string } & Record<string, unknown>): Promise<unknown> {
    const id = String(asked.id ?? "");
    switch (asked.act) {
      case "state":
        return this.#state();
      case "words":
        return this.#indexWords();
      case "pictures":
        return this.#indexOwnPictures();
      case "add":
        return this.#add(id, asked.kind === "drawing" ? "drawing" : "photo", {
          thumbnail: String(asked.thumbnail),
          picture: String(asked.picture),
        });
      case "read":
        return this.#read(id);
      case "judge":
        this.#sql.exec(
          "UPDATE trial_pictures SET verdict = ? WHERE member_id = ? AND id = ?",
          ...[String(asked.verdict), this.#memberId, id],
        );
        return {};
      case "remove":
        this.#sql.exec(
          "DELETE FROM trial_pictures WHERE member_id = ? AND id = ? AND kind = 'photo'",
          ...[this.#memberId, id],
        );
        return {};
      case "search":
        return this.#search(String(asked.typed ?? ""), asked.right as string[]);
      case "right":
        return this.#alsoRight(Number(id), String(asked.key));
      case "forget":
        this.#sql.exec(
          "DELETE FROM trial_searches WHERE member_id = ? AND id = ?",
          ...[this.#memberId, Number(id)],
        );
        return {};
      case "time":
        return this.#time(Number(asked.pieces), asked.size === 768 ? 768 : 256);
      case "figures":
        return this.#figures();
      default:
        throw new Error(`The trial can't ${asked.act}.`);
    }
  }

  /** A photo's, a drawing's or a page's picture, as its data address, or null when there's none. */
  image(id: string): string | null {
    return (
      first<{ thumbnail: string }>(
        this.#sql,
        "SELECT thumbnail FROM trial_pictures WHERE member_id = ? AND id = ?",
        this.#memberId,
        id,
      )?.thumbnail ?? null
    );
  }

  #state() {
    const pages = pagesOf(this.#sql, this.#memberId);
    const known = this.#knownKeys();
    const pieces = pages.flatMap(piecesOf);
    const shown = this.#shown();
    const drawings = this.#sql
      .exec<{ id: string }>(
        `SELECT drawings.id FROM drawings JOIN spaces ON spaces.item_id = drawings.space_id
         WHERE (spaces.shared = 1 OR spaces.owner_id = ?)
           AND EXISTS (SELECT 1 FROM strokes WHERE strokes.drawing_id = drawings.id)
         ORDER BY drawings.id DESC LIMIT 40`,
        this.#memberId,
      )
      .toArray()
      .map(({ id }) => id)
      .filter((id) => !shown.some((each) => each.id === id));
    return {
      pages: pages.length,
      pieces: pieces.length,
      wordsLeft: pieces.filter(({ key }) => !known.has(key)).length,
      picturesLeft: this.#ownPictures(pages).filter(({ id }) => !shown.some((s) => s.id === id))
        .length,
      drawingsLeft: drawings,
      hasTimes: first(this.#sql, "SELECT 1 FROM trial_times LIMIT 1") !== null,
      shown: shown.map(({ id, kind, page_id, words, verdict }) => ({
        ...{ id, kind, words, verdict },
        page: pages.find((page) => page.id === page_id)?.title ?? "",
      })),
      things: pages.map(({ id, title, lines, parentTitle, spaceTitle, isSpace }) => ({
        key: id,
        title: title || lines.find(({ words }) => words !== "")?.words.slice(0, 60) || "Untitled",
        where: isSpace ? "Space" : parentTitle || spaceTitle,
      })),
      searches: this.#searches().map((search) => this.#resultOf(search, pages)),
    };
  }

  async #indexWords() {
    await this.#learnUsual();
    const pieces = pagesOf(this.#sql, this.#memberId).flatMap(piecesOf);
    const known = this.#knownKeys();
    const left = pieces.filter(({ key }) => !known.has(key));
    const now = left.slice(0, atOnce);
    if (now.length > 0) {
      const { value, units } = await meaningsOf(now.map(({ text }) => text));
      now.forEach(({ key }, at) => {
        const vector = value[at]?.slice().buffer as ArrayBuffer;
        const row = { member_id: this.#memberId, key, vector, units: units / now.length };
        insert(this.#sql, "trial_pieces", row);
      });
    }
    return { left: left.length - now.length, pieces: pieces.length };
  }

  async #indexOwnPictures() {
    const shown = new Set(this.#shown().map(({ id }) => id));
    const pages = pagesOf(this.#sql, this.#memberId);
    const left = this.#ownPictures(pages).filter(({ id }) => !shown.has(id));
    const [now] = left;
    if (now) {
      const stored = first<{ picture: ArrayBuffer; thumbnail: ArrayBuffer }>(
        this.#sql,
        "SELECT picture, thumbnail FROM pictures WHERE id = ?",
        now.id,
      );
      if (stored) {
        await this.#keep(now.id, "own", now.pageId, now.lineId, {
          thumbnail: addressOf(stored.thumbnail),
          picture: addressOf(stored.picture),
        });
      }
    }
    return { left: Math.max(left.length - 1, 0) };
  }

  #ownPictures(pages: readonly Page[]) {
    const kept = new Set(
      this.#sql
        .exec<{ id: string }>("SELECT id FROM pictures")
        .toArray()
        .map(({ id }) => id),
    );
    return pages.flatMap((page) =>
      page.lines
        .filter(({ pictureId }) => kept.has(pictureId))
        .map(({ id, pictureId }) => ({ id: pictureId, pageId: page.id, lineId: id })),
    );
  }

  async #add(id: string, kind: Kind, addresses: Record<File, string>) {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("That isn't an id.");
    for (const file of files) {
      if (!addresses[file].startsWith("data:image/jpeg;base64,")) throw new Error("Not a JPEG.");
    }
    await this.#keep(id, kind, "", "", addresses);
    return {};
  }

  async #keep(
    id: string,
    kind: Shown["kind"],
    pageId: string,
    lineId: string,
    { thumbnail, picture }: Record<File, string>,
  ) {
    const [small, large] = await Promise.all([
      meaningOfPicture(thumbnail),
      meaningOfPicture(picture),
    ]);
    this.#sql.exec("DELETE FROM trial_pictures WHERE member_id = ? AND id = ?", this.#memberId, id);
    insert(this.#sql, "trial_pictures", {
      ...{ member_id: this.#memberId, id, kind, page_id: pageId, line_id: lineId },
      ...{ thumbnail, picture },
      thumbnail_vector: small.value.slice().buffer as ArrayBuffer,
      picture_vector: large.value.slice().buffer as ArrayBuffer,
      thumbnail_units: small.units,
      picture_units: large.units,
    });
  }

  async #read(id: string) {
    const found = first<{ thumbnail: string; picture: string }>(
      this.#sql,
      "SELECT thumbnail, picture FROM trial_pictures WHERE member_id = ? AND id = ?",
      this.#memberId,
      id,
    );
    if (!found) return { words: "" };
    const [small, large] = await Promise.all([wordsIn(found.thumbnail), wordsIn(found.picture)]);
    this.#sql.exec(
      `UPDATE trial_pictures SET words = ?, small_words = ?, read_units = ?, small_read_units = ?
       WHERE member_id = ? AND id = ?`,
      ...[large.value, small.value, large.units, small.units, this.#memberId, id],
    );
    return { words: large.value };
  }

  async #search(typed: string, right: readonly string[]) {
    const words = typed.trim().slice(0, 200);
    if (words === "" || !Array.isArray(right)) throw new Error("Write what you'd type.");
    await this.#learnUsual();
    const { value } = await meaningsOf([`task: search result | query: ${words}`]);
    insert(this.#sql, "trial_searches", {
      member_id: this.#memberId,
      typed: words,
      right: JSON.stringify(right.map(String)),
      vector: value[0]?.slice().buffer as ArrayBuffer,
    });
    const search = this.#searches().at(-1) as SearchRow;
    return this.#resultOf(search, pagesOf(this.#sql, this.#memberId));
  }

  #alsoRight(id: number, key: string) {
    const search = this.#searches().find((each) => each.id === id);
    if (!search) throw new Error("There's no such search.");
    const right = JSON.stringify([...new Set([...(JSON.parse(search.right) as string[]), key])]);
    this.#sql.exec("UPDATE trial_searches SET right = ? WHERE id = ?", right, id);
    return this.#resultOf({ ...search, right }, pagesOf(this.#sql, this.#memberId));
  }

  async #learnUsual(): Promise<void> {
    if (first(this.#sql, "SELECT 1 FROM trial_usual")) return;
    const { value } = await meaningsOf(
      everydaySearches.map((words) => `task: search result | query: ${words}`),
    );
    for (const size of sizes) {
      const mean = new Float32Array(size);
      for (const vector of value) {
        const part = unit(cut(vector, size));
        for (let at = 0; at < size; at += 1) mean[at] = (mean[at] ?? 0) + (part[at] ?? 0);
      }
      const vector = mean.map((sum) => sum / value.length).buffer as ArrayBuffer;
      this.#sql.exec(
        "INSERT OR REPLACE INTO trial_usual (size, vector) VALUES (?, ?)",
        size,
        vector,
      );
    }
  }

  #usualOf(size: Size): Float32Array {
    const stored = first<{ vector: ArrayBuffer }>(
      this.#sql,
      "SELECT vector FROM trial_usual WHERE size = ?",
      size,
    );
    return stored ? new Float32Array(stored.vector) : new Float32Array(size);
  }

  #resultOf(search: SearchRow, pages: readonly Page[]) {
    const right = JSON.parse(search.right) as string[];
    const found = this.#candidates(search, pages, usual)
      .flatMap((each) => {
        const place = placeOf({
          ...each,
          words: closer(each.words),
          picture: closer(each.picture),
        });
        return place === null ? [] : [{ ...each, place }];
      })
      .sort((one, other) => one.place - other.place);
    const at = found.findIndex(({ key }) => right.includes(key));
    return {
      id: search.id,
      typed: search.typed,
      isAbsent: right.length === 0,
      place: at < 0 ? null : at + 1,
      count: found.length,
      top: found.slice(0, 5).map(({ key, title, where, said, image }) => ({
        ...{ key, title, where, said, image },
        isRight: right.includes(key),
      })),
    };
  }

  #candidates(
    search: SearchRow,
    pages: readonly Page[],
    { split, size, file }: typeof usual,
  ): Candidate[] {
    const asked = unit(cut(new Float32Array(search.vector), size));
    const usually = this.#usualOf(size);
    const scoreOf = (vector: Float32Array): Score => {
      const part = unit(cut(vector, size));
      return { plain: product(asked, part), usual: product(usually, part) };
    };
    const vectors = this.#vectors();
    const own = this.#shownWith(file);
    const candidates: Candidate[] = [];
    for (const page of pages) {
      let best = { score: none, lineId: "", said: "" };
      for (const piece of piecesOf(page)) {
        const vector = piece.splits.includes(split) && vectors.get(piece.key);
        if (!vector) continue;
        const score = scoreOf(vector);
        const said = piece.lineId === "" ? "" : piece.text.replace(/^.*? \| text: /s, "");
        if (closer(score) > closer(best.score))
          best = { score, lineId: piece.lineId, said: said.slice(0, 120) };
      }
      const pictures = own
        .filter(({ page_id }) => page_id === page.id)
        .map((each) => ({ ...each, score: scoreOf(each.vector) }))
        .sort((one, other) => closer(other.score) - closer(one.score));
      const [picture] = pictures;
      candidates.push({
        ...{ key: page.id, type: "page", lineId: best.lineId, said: best.said },
        title: page.title || "Untitled",
        where: page.isSpace ? "Space" : page.parentTitle || page.spaceTitle,
        image: picture && closer(picture.score) > closer(best.score) ? picture.id : "",
        words: best.score,
        picture: picture?.score ?? none,
        rank: wordRank(page, search.typed),
        ...{ done: page.done, archived: page.archived },
      });
    }
    for (const { id, kind, vector } of own) {
      if (kind === "own") continue;
      candidates.push({
        ...{ key: id, type: kind, lineId: "", said: "", image: id, where: "" },
        title: kind === "photo" ? "A photo you added" : "A drawing",
        words: none,
        picture: scoreOf(vector),
        ...{ rank: null, done: false, archived: false },
      });
    }
    return candidates;
  }

  #time(pieces: number, size: Size) {
    if (!first(this.#sql, "SELECT 1 FROM trial_times LIMIT 1")) {
      for (const each of sizes) {
        for (let row = 0; row < 2000; row += 1) {
          const vector = Float32Array.from({ length: each }, () => Math.random() - 0.5);
          insert(this.#sql, "trial_times", { size: each, vector: vector.buffer as ArrayBuffer });
        }
      }
    }
    const asked = Float32Array.from({ length: size }, () => Math.random() - 0.5);
    let [compared, best] = [0, -1];
    while (compared < pieces) {
      for (const { vector } of this.#sql.exec<{ vector: ArrayBuffer }>(
        "SELECT vector FROM trial_times WHERE size = ?",
        size,
      )) {
        best = Math.max(best, product(asked, new Float32Array(vector)));
        compared += 1;
        if (compared >= pieces) break;
      }
    }
    console.log(JSON.stringify({ trial: "time", pieces, size, compared }));
    return { compared, best };
  }

  #figures() {
    const pages = pagesOf(this.#sql, this.#memberId);
    const { units, pieces } = this.#sql
      .exec<{ units: number; pieces: number }>(
        `SELECT coalesce(sum(units), 0) AS units, count(*) AS pieces FROM trial_pieces
         WHERE member_id = ?`,
        this.#memberId,
      )
      .one();
    const all = pages.flatMap(piecesOf);
    const about = {
      pages: pages.length,
      twins: pages.reduce((sum, { twins }) => sum + twins.length, 0),
      indexed: pieces,
      perSplit: splits.map((split) => all.filter((piece) => piece.splits.includes(split)).length),
      units,
      cutoffsUsed: usual,
      photos: this.#shown().map((each) => ({
        ...{ kind: each.kind, units: [each.thumbnail_units, each.picture_units] },
        readUnits: [each.small_read_units, each.read_units],
        letters: each.words === null ? null : each.words.length,
        smallFound: shareOf(each.words ?? "", each.small_words ?? ""),
        verdict: each.verdict,
      })),
    };
    const lines: unknown[] = [about];
    const searches = this.#searches();
    searches.forEach((search, index) => {
      lines.push(this.#figuresOf(search, index + 1, pages));
    });
    const stamp = Date.now();
    lines.forEach((line, part) => {
      console.log(JSON.stringify({ trial: "figures", stamp, part, of: lines.length, line }));
    });
    return { sent: searches.length, figures: lines };
  }

  #figuresOf(search: SearchRow, number: number, pages: readonly Page[]) {
    const right = JSON.parse(search.right) as string[];
    const things = new Map<string, { at: number; each: Candidate }>();
    const nameOf = (each: Candidate) => {
      const known = things.get(each.key);
      if (known) return known.at;
      things.set(each.key, { at: things.size, each });
      return things.size - 1;
    };
    const best = (all: Candidate[], by: "words" | "picture") => {
      const some = all.filter((each) => each[by].plain > -1);
      const plainly = [...some].sort((a, b) => b[by].plain - a[by].plain).slice(0, 12);
      const sorted = some.sort((a, b) => closer(b[by]) - closer(a[by]));
      const kept = sorted.filter(
        (each, at) =>
          at < 12 || plainly.includes(each) || right.includes(each.key) || each.rank !== null,
      );
      return kept
        .slice(0, 40)
        .map((each) => [nameOf(each), round(each[by].plain), round(each[by].usual)]);
    };
    const words: Record<string, unknown> = {};
    const pictures: Record<string, unknown> = {};
    for (const size of sizes) {
      for (const split of splits) {
        words[`${split} ${size}`] = best(
          this.#candidates(search, pages, { split, size, file: "thumbnail" }),
          "words",
        );
      }
      for (const file of files) {
        pictures[`${file} ${size}`] = best(
          this.#candidates(search, pages, { split: "page", size, file }),
          "picture",
        );
      }
    }
    return {
      number,
      typedWords: search.typed.split(/\s+/).length,
      isAbsent: right.length === 0,
      things: [...things.values()].map(({ each }) => ({
        ...{ type: each.type, right: right.includes(each.key), rank: each.rank },
        ...(each.done ? { done: true } : {}),
        ...(each.archived ? { archived: true } : {}),
      })),
      words,
      pictures,
    };
  }

  #shown(): Shown[] {
    return this.#sql
      .exec<Shown>(
        `SELECT id, kind, page_id, line_id, thumbnail_units, picture_units, words, small_words,
           read_units, small_read_units, verdict
         FROM trial_pictures WHERE member_id = ? ORDER BY id`,
        this.#memberId,
      )
      .toArray();
  }

  #shownWith(file: File) {
    return this.#sql
      .exec<{ id: string; kind: Shown["kind"]; page_id: string; vector: ArrayBuffer }>(
        `SELECT id, kind, page_id, ${file === "picture" ? "picture" : "thumbnail"}_vector AS vector
         FROM trial_pictures WHERE member_id = ?`,
        this.#memberId,
      )
      .toArray()
      .map((each) => ({ ...each, vector: new Float32Array(each.vector) }));
  }

  #searches(): SearchRow[] {
    return this.#sql
      .exec<SearchRow>(
        "SELECT id, typed, right, vector FROM trial_searches WHERE member_id = ? ORDER BY id",
        this.#memberId,
      )
      .toArray();
  }

  #knownKeys(): Set<string> {
    const rows = this.#sql
      .exec<{ key: string }>("SELECT key FROM trial_pieces WHERE member_id = ?", this.#memberId)
      .toArray();
    return new Set(rows.map(({ key }) => key));
  }

  #vectors(): Map<string, Float32Array> {
    const rows = this.#sql
      .exec<{ key: string; vector: ArrayBuffer }>(
        "SELECT key, vector FROM trial_pieces WHERE member_id = ?",
        this.#memberId,
      )
      .toArray();
    return new Map(rows.map(({ key, vector }) => [key, new Float32Array(vector)]));
  }
}

function cut(vector: Float32Array, size: Size): Float32Array {
  return vector.length === size ? vector : vector.subarray(0, size);
}

function product(one: Float32Array, other: Float32Array): number {
  let sum = 0;
  for (let at = 0; at < one.length; at += 1) sum += (one[at] as number) * (other[at] as number);
  return sum;
}

function unit(vector: Float32Array): Float32Array {
  const length = Math.sqrt(product(vector, vector));
  return vector.map((each) => each / length);
}

function addressOf(bytes: ArrayBuffer): string {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return `data:image/jpeg;base64,${btoa(binary)}`;
}

function shareOf(words: string, found: string): number | null {
  const [all, some] = [words, found].map((each) => new Set(hashesOf(each)));
  if (!all || !some || all.size === 0) return null;
  return round([...all].filter((word) => some.has(word)).length / all.size);
}

function hashesOf(words: string): string[] {
  return (words.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).map(hashOf);
}

function round(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}
