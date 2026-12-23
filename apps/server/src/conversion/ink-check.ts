import { timestampMs } from "@bufbuild/protobuf/wkt";
import { StrokeInput, StrokeTool } from "@foyer/shared/gen/foyer/documents/v1/ink_pb";
import type { Ink } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { inkOfDrawing } from "../documents/ink";
import { calendarPageOf } from "./calendar-page";
import type { Check } from "./check";
import { inkPicture } from "./ink-picture";
import type { NewDrawing } from "./rows";
import type { TodaysPage, TodaysStroke } from "./today";

const inputs: Record<number, TodaysStroke["input"]> = {
  [StrokeInput.PENCIL]: "pencil",
  [StrokeInput.FINGER]: "finger",
  [StrokeInput.MOUSE]: "mouse",
  [StrokeInput.STYLUS]: "stylus",
};
const tools: Record<number, TodaysStroke["tool"]> = {
  [StrokeTool.PEN]: "pen",
  [StrokeTool.MONOLINE]: "monoline",
};

/** Compares one page's ink with its drawing, as a member who sees it receives it: every stroke, the
 *  page's size and guides, what it's tied to, and a picture of each. */
export function checkInk(
  check: Check,
  given: {
    page: TodaysPage;
    strokes: readonly TodaysStroke[];
    drawing: NewDrawing;
    title: string;
    sql: SqlStorage;
    memberId: string;
  },
): void {
  const { page, strokes, drawing, title, sql, memberId } = given;
  const { id, item_id, space_id } = drawing;
  const expect = (holds: boolean, detail: string) => check.expect(holds, space_id, title, detail);
  const ink = inkOfDrawing(sql, memberId, id);
  const now = ink.drawings.find((each) => each.id === id);
  if (!now) {
    expect(false, "Its drawing isn't there.");
    return;
  }
  const tied =
    page.item_id === null
      ? now.itemId === "" && now.date === calendarPageOf(page.id).date
      : (now.itemId === page.item_id || item_id === null) && now.date === "";
  expect(tied && now.spaceId === space_id, "Its drawing is tied to something else.");
  const sameSize = isNear(page.width, now.width) && isNear(page.height, now.height);
  expect(sameSize && now.guides === page.guides, "Its drawing's size or guides are different.");
  const strokesNow = strokesOf(ink, id);
  const byId = new Map(strokesNow.map((stroke) => [stroke.id, stroke]));
  for (const stroke of strokes) {
    expect(sameStroke(stroke, byId.get(stroke.id)), "One of its strokes is different.");
  }
  expect(strokes.length === strokesNow.length, "Its drawing has more or fewer strokes.");
  expect(inkPicture(page, strokes) === inkPicture(now, strokesNow), "Its ink looks different.");
}

/** A drawing's strokes from the new store, as today's store has them. */
export function strokesOf(ink: Ink, drawingId: string): TodaysStroke[] {
  return ink.strokes
    .filter((stroke) => stroke.drawingId === drawingId)
    .map(({ id, drawnBy, drawnAt, input, tool, colour, size, samples }) => ({
      id,
      drawn_by: drawnBy,
      drawn_at: drawnAt ? timestampMs(drawnAt) : 0,
      input: inputs[input] ?? "pencil",
      tool: tools[tool] ?? "pen",
      colour,
      size,
      samples: samples.slice().buffer as ArrayBuffer,
    }));
}

function sameStroke(was: TodaysStroke, now: TodaysStroke | undefined): boolean {
  if (!now) return false;
  const bytes = [new Uint8Array(was.samples), new Uint8Array(now.samples)] as const;
  return (
    was.drawn_by === now.drawn_by &&
    was.drawn_at === now.drawn_at &&
    was.input === now.input &&
    was.tool === now.tool &&
    was.colour === now.colour &&
    isNear(was.size, now.size) &&
    sameBytes(...bytes)
  );
}

function isNear(a: number, b: number): boolean {
  return Math.fround(a) === Math.fround(b);
}

/** Whether two files, or two strokes' samples, are the same byte for byte. */
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, at) => byte === b[at]);
}
