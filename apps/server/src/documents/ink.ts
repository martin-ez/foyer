import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  type Drawing,
  DrawingSchema,
  type Stroke,
  type StrokeInput,
  StrokeSchema,
  type StrokeTool,
} from "@foyer/shared/gen/foyer/documents/v1/ink_pb";
import { type Ink, InkSchema } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { inJson } from "./act";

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
  const drawings = sql
    .exec<StoredDrawing>(
      `SELECT drawings.id, drawings.item_id, drawings.space_id, drawings.width, drawings.height,
         drawings.guides, drawings.date, drawings.under
       FROM drawings JOIN spaces ON spaces.item_id = drawings.space_id
         LEFT JOIN items ON items.id = drawings.item_id
       WHERE coalesce(drawings.item_id, drawings.space_id) = ? AND items.deleted_at IS NULL
         AND (spaces.shared = 1 OR spaces.owner_id = ?)
       ORDER BY drawings.id`,
      itemId,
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
