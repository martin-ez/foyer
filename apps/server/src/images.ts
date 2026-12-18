import {
  type ImageFileKind,
  imageFileLimits,
  imagesStorageLimit,
  isId,
  isSameShape,
  jpegSize,
} from "@foyer/shared";
import { spaceIsArchived } from "./archived";
import { canSeePage } from "./pages";
import { joinPageSpace } from "./rows";

const day = 24 * 60 * 60 * 1000;

/** How long a picture's files are kept once no sticker shows it, so that Undo and changes from
 *  devices that were offline can still show it. */
export const unshownImageLifetime = 30 * day;

/** How often the household looks for pictures no sticker shows. */
export const imageSweepInterval = day;

/** A picture and its thumbnail, as a device uploads them for a page. */
export type ImageUpload = {
  imageId: string;
  pageId: string;
  picture: Uint8Array;
  thumbnail: Uint8Array;
};

/** What became of an upload: kept, refused with the reason, or refused because pictures would take
 *  more than they may. */
export type Uploaded = "uploaded" | "full" | { refused: string };

/** Keeps a picture and its thumbnail for a note's page the member sees, in a space that isn't
 *  archived, after checking both are JPEGs of the same shape within their limits, and that pictures
 *  stay within theirs. Keeping an image again has no effect. */
export function keepImage(
  sql: SqlStorage,
  memberId: string,
  upload: ImageUpload,
  now: number,
): Uploaded {
  const { imageId, pageId, picture, thumbnail } = upload;
  if (!isId(imageId)) return { refused: "An image's id must be a UUID version 7." };
  if (sql.exec("SELECT 1 FROM image_files WHERE id = ?", imageId).toArray().length > 0) {
    return "uploaded";
  }
  const [page] = sql
    .exec<{ item_kind: string | null; archived: number | null }>(
      `SELECT page_items.kind AS item_kind, spaces.archived FROM pages ${joinPageSpace}
       WHERE pages.id = ?`,
      pageId,
    )
    .toArray();
  if (!page || !canSeePage(sql, memberId, pageId)) return { refused: "There's no such page." };
  if (page.item_kind !== "note") return { refused: "A picture goes only on a note's page." };
  if (page.archived) return { refused: spaceIsArchived };

  const size = jpegSize(picture);
  const smallSize = jpegSize(thumbnail);
  if (!size || !smallSize) return { refused: "A picture and its thumbnail must be JPEGs." };
  const problem =
    fileProblem("picture", picture, size) ?? fileProblem("thumbnail", thumbnail, smallSize);
  if (problem) return { refused: problem };
  if (!isSameShape(size, smallSize)) {
    return { refused: "A thumbnail must have its picture's shape." };
  }
  const { used } = sql
    .exec<{ used: number }>(
      "SELECT coalesce(sum(length(picture) + length(thumbnail)), 0) AS used FROM image_files",
    )
    .one();
  if (used + picture.length + thumbnail.length > imagesStorageLimit) return "full";

  sql.exec(
    `INSERT INTO image_files (id, page_id, uploaded_by, uploaded_at, width, height, picture,
       thumbnail, unshown_since)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    imageId,
    pageId,
    memberId,
    now,
    size.width,
    size.height,
    bufferOf(picture),
    bufferOf(thumbnail),
    now,
  );
  return "uploaded";
}

function bufferOf(bytes: Uint8Array): ArrayBuffer {
  const whole = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength;
  return whole && bytes.buffer instanceof ArrayBuffer ? bytes.buffer : bytes.slice().buffer;
}

function fileProblem(
  kind: ImageFileKind,
  file: Uint8Array,
  size: { width: number; height: number },
): string | null {
  const { side, bytes } = imageFileLimits[kind];
  const name = kind === "picture" ? "A picture" : "A thumbnail";
  if (Math.max(size.width, size.height) > side) {
    return `${name} can't be more than ${side} pixels on its longest side.`;
  }
  if (file.length > bytes) return `${name} can't be larger than ${bytes / 1000} KB.`;
  return null;
}

/** One of a picture's files, for a member who sees its page, or null when there's no such image or
 *  they can't see it. */
export function imageFile(
  sql: SqlStorage,
  memberId: string,
  imageId: string,
  kind: ImageFileKind,
): Uint8Array | null {
  const column = kind === "picture" ? "picture" : "thumbnail";
  const [image] = sql
    .exec<{ page_id: string; file: ArrayBuffer }>(
      `SELECT page_id, ${column} AS file FROM image_files WHERE id = ?`,
      imageId,
    )
    .toArray();
  if (!image || !canSeePage(sql, memberId, image.page_id)) return null;
  return new Uint8Array(image.file);
}

/** Whether a sticker shows an image. */
export function imageShownBy(sql: SqlStorage, imageId: string): boolean {
  return sql.exec("SELECT 1 FROM stickers WHERE image_id = ?", imageId).toArray().length > 0;
}

const sweptKey = "images swept";

/** Deletes the files of pictures no sticker has shown for `unshownImageLifetime`, once a day while
 *  the household keeps any, in its alarm. That covers a picture peeled off, one whose page or note
 *  was deleted, and one uploaded but never stuck. */
export class Images {
  readonly #storage: DurableObjectStorage;
  readonly #wake: (at: number) => void;

  /** `wake` asks for the household's alarm, which runs `work`, at a time. */
  constructor(storage: DurableObjectStorage, wake: (at: number) => void) {
    this.#storage = storage;
    this.#wake = wake;
  }

  /** Asks for the alarm when the next look is due, if the household keeps any pictures. */
  schedule(): void {
    const kept = this.#storage.sql.exec("SELECT 1 FROM image_files LIMIT 1").toArray().length > 0;
    if (!kept) return;
    const swept = this.#storage.kv.get<number>(sweptKey);
    this.#wake(swept === undefined ? Date.now() : swept + imageSweepInterval);
  }

  /** Marks when each picture stopped showing on a sticker, deletes those unshown for long enough,
   *  and asks for the alarm again, when a look is due. */
  work(now: number): void {
    const swept = this.#storage.kv.get<number>(sweptKey);
    if (swept !== undefined && now < swept + imageSweepInterval) return;
    const { sql } = this.#storage;
    const shown = "SELECT image_id FROM stickers WHERE image_id IS NOT NULL";
    sql.exec(
      `UPDATE image_files SET unshown_since = NULL
       WHERE unshown_since IS NOT NULL AND id IN (${shown})`,
    );
    sql.exec(
      `UPDATE image_files SET unshown_since = ? WHERE unshown_since IS NULL AND id NOT IN (${shown})`,
      now,
    );
    sql.exec("DELETE FROM image_files WHERE unshown_since <= ?", now - unshownImageLifetime);
    this.#storage.kv.put(sweptKey, now);
    this.schedule();
  }
}
