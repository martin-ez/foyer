import type { PictureValue } from "@foyer/shared/documents";
import { type Line, LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";

/** The picture on a line, or null on a line of any other kind. */
export function pictureOf({ kind, picture }: Line): PictureValue | null {
  if (kind !== LineKind.PICTURE || !picture) return null;
  const { pictureId, width, height } = picture;
  return { pictureId, width, height };
}
