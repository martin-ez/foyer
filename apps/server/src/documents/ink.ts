import { create } from "@bufbuild/protobuf";
import { timestampFromMs, timestampMs } from "@bufbuild/protobuf/wkt";
import {
  type Drawing,
  DrawingSchema,
  type Stroke,
  type StrokeInput,
  StrokeSchema,
  type StrokeTool,
} from "@foyer/shared/gen/foyer/documents/v1/ink_pb";
import { type Ink, InkSchema } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { inJson, insert } from "./act";

/** Stores a drawing with its strokes, as moving today's ink into the new store does. No device
 *  adds ink. */
export function keepDrawing(
  sql: SqlStorage,
  drawing: Drawing,
  strokes: readonly Stroke[],
  seq: number,
): void {
  const { id, itemId, spaceId, width, height, guides, date, under } = drawing;
  const place = { id, item_id: itemId === "" ? null : itemId, space_id: spaceId };
  insert(sql, "drawings", { ...place, width, height, guides, date, under, seq });
  for (const stroke of strokes) {
    const { input, tool, colour, size } = stroke;
    insert(sql, "strokes", {
      id: stroke.id,
      drawing_id: id,
      drawn_by: stroke.drawnBy,
      drawn_at: stroke.drawnAt ? timestampMs(stroke.drawnAt) : 0,
      input,
      tool,
      colour,
      size,
      samples: stroke.samples.slice().buffer,
    });
  }
}

/** A drawing as it's stored. */
export type StoredDrawing = {
  id: string;
  item_id: string | null;
  space_id: string;
  width: number;
  height: number;
  guides: string;
  date: string;
  under: string;
};

/** A stored drawing, as devices receive it. */
export function drawingOf(row: StoredDrawing): Drawing {
  const { id, item_id, space_id, width, height, guides, date, under } = row;
  const place = { id, itemId: item_id ?? "", spaceId: space_id };
  return create(DrawingSchema, { ...place, width, height, guides, date, under });
}

/** The stored ink of an item's document, or for a space, of its document and what only the space
 *  has. Empty for something the member can't see. */
export function inkOf(sql: SqlStorage, memberId: string, itemId: string): Ink {
  return inkWhere(sql, "coalesce(drawings.item_id, drawings.space_id) = ?", itemId, memberId);
}

/** One drawing with its strokes, or nothing for one the member can't see. */
export function inkOfDrawing(sql: SqlStorage, memberId: string, drawingId: string): Ink {
  return inkWhere(sql, "drawings.id = ?", drawingId, memberId);
}

function inkWhere(sql: SqlStorage, condition: string, id: string, memberId: string): Ink {
  const drawings = sql
    .exec<StoredDrawing>(
      `SELECT drawings.id, drawings.item_id, drawings.space_id, drawings.width, drawings.height,
         drawings.guides, drawings.date, drawings.under
       FROM drawings JOIN spaces ON spaces.item_id = drawings.space_id
         LEFT JOIN items ON items.id = drawings.item_id
       WHERE ${condition} AND items.deleted_at IS NULL
         AND (spaces.shared = 1 OR spaces.owner_id = ?)
       ORDER BY drawings.id`,
      id,
      memberId,
    )
    .toArray();
  const strokes = sql
    .exec<StoredStroke>(
      `SELECT * FROM strokes WHERE drawing_id ${inJson} ORDER BY id`,
      JSON.stringify(drawings.map((drawing) => drawing.id)),
    )
    .toArray();
  return create(InkSchema, { drawings: drawings.map(drawingOf), strokes: strokes.map(strokeOf) });
}

type StoredStroke = {
  id: string;
  drawing_id: string;
  drawn_by: string;
  drawn_at: number;
  input: StrokeInput;
  tool: StrokeTool;
  colour: number;
  size: number;
  samples: ArrayBuffer;
};

function strokeOf(row: StoredStroke): Stroke {
  const { id, drawing_id, drawn_by, drawn_at, input, tool, colour, size, samples } = row;
  return create(StrokeSchema, {
    id,
    drawingId: drawing_id,
    drawnBy: drawn_by,
    drawnAt: timestampFromMs(drawn_at),
    input,
    tool,
    colour,
    size,
    samples: new Uint8Array(samples),
  });
}
