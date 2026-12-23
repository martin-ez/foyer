import { create, toBinary } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { newId } from "@foyer/shared/documents";
import { StrokeInput, StrokeTool } from "@foyer/shared/gen/foyer/documents/v1/ink_pb";
import { InkSchema } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { theStore } from "./device";

/** Stores a drawing of one stroke that a member drew, in an item's document or on the Calendar. */
export async function drawAs(memberId: string, spaceId: string, itemId = "") {
  const drawing = {
    id: newId(),
    itemId,
    spaceId,
    width: 700,
    height: 400,
    guides: "dots",
    date: itemId === "" ? "2026-12-22" : "",
    under: "Bins",
  };
  const stroke = {
    id: newId(),
    drawingId: drawing.id,
    drawnBy: memberId,
    drawnAt: timestampFromMs(Date.UTC(2026, 11, 1)),
    input: StrokeInput.PENCIL,
    tool: StrokeTool.PEN,
    colour: 0x2a3b4c,
    size: 2,
    samples: new Uint8Array([1, 2, 3]),
  };
  const ink = create(InkSchema, { drawings: [drawing], strokes: [stroke] });
  await theStore().keepInk(toBinary(InkSchema, ink));
  return { drawing, stroke };
}
