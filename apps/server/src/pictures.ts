import {
  isId,
  jpegSize,
  type PictureFile,
  pictureFilesProblem,
  pictureStorageLimit,
} from "@foyer/shared";
import { finds, first, insert } from "./act";
import { deletedLifetime } from "./places";

/** A picture's two files, as a device uploads them with the id its line names. */
export type PictureUpload = { pictureId: string } & Record<PictureFile, Uint8Array>;

/** What became of an upload: kept, refused with the reason, or refused because the household's
 *  pictures would take more than they may. */
export type Uploaded = "uploaded" | "full" | { refused: string };

/** Why a picture isn't kept when the household's would take more than they may. */
export const noRoomForPictures =
  "Pictures already take all the room the household keeps for them. Deleted ones give their room back after 30 days.";

/** Keeps a picture's files, before or after the line that shows it arrives. Keeping one again has
 *  no effect. */
export function keepPicture(
  sql: SqlStorage,
  memberId: string,
  { pictureId, picture, thumbnail }: PictureUpload,
  now: number,
): Uploaded {
  if (!isId(pictureId)) return { refused: "A picture's id must be a UUID version 7." };
  if (finds(sql, "SELECT 1 FROM pictures WHERE id = ?", pictureId)) return "uploaded";
  const problem = pictureFilesProblem({ picture, thumbnail });
  if (problem) return { refused: problem };
  if (picturesSize(sql) + picture.length + thumbnail.length > pictureStorageLimit) return "full";
  insert(sql, "pictures", {
    id: pictureId,
    uploaded_by: memberId,
    uploaded_at: now,
    picture: picture.slice().buffer as ArrayBuffer,
    thumbnail: thumbnail.slice().buffer as ArrayBuffer,
  });
  return "uploaded";
}

/** How many bytes the files of all the household's pictures take. */
export function picturesSize(sql: SqlStorage): number {
  return sql
    .exec<{ size: number }>(
      "SELECT coalesce(sum(length(picture) + length(thumbnail)), 0) AS size FROM pictures",
    )
    .one().size;
}

/** The size in pixels of a picture that a member uploaded, or null when they uploaded none with this
 *  id. */
export function uploadedSize(
  sql: SqlStorage,
  memberId: string,
  pictureId: string,
): { width: number; height: number } | null {
  const query = "SELECT picture AS bytes FROM pictures WHERE id = ? AND uploaded_by = ?";
  const found = first<{ bytes: ArrayBuffer }>(sql, query, pictureId, memberId);
  return found && jpegSize(new Uint8Array(found.bytes));
}

/** One of a picture's files, for a member who sees a line that shows it, or null for anyone else
 *  and while it hasn't arrived. */
export function pictureFile(
  sql: SqlStorage,
  memberId: string,
  pictureId: string,
  file: PictureFile,
): Uint8Array | null {
  const column = file === "picture" ? "picture" : "thumbnail";
  const found = first<{ bytes: ArrayBuffer }>(
    sql,
    `SELECT ${column} AS bytes FROM pictures WHERE id = ?1 AND EXISTS (
       SELECT 1 FROM lines JOIN spaces ON spaces.item_id = lines.space_id
       WHERE lines.picture_id = ?1 AND lines.deleted_at IS NULL
         AND (spaces.shared = 1 OR spaces.owner_id = ?2)
     )`,
    pictureId,
    memberId,
  );
  return found && new Uint8Array(found.bytes);
}

/** Erases the files of pictures that no line shows, once they've been here as long as something
 *  deleted is kept. A deleted line still counts until it's erased. */
export function erasePictures(sql: SqlStorage, now: number): void {
  sql.exec(
    `DELETE FROM pictures WHERE uploaded_at <= ?
       AND id NOT IN (SELECT picture_id FROM lines WHERE picture_id IS NOT NULL)`,
    now - deletedLifetime,
  );
}
