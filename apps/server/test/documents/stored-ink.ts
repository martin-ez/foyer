import { runInDurableObject } from "cloudflare:test";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { newId } from "@foyer/shared/documents";
import { StrokeInput, StrokeTool } from "@foyer/shared/gen/foyer/documents/v1/ink_pb";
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
  const drawnAt = Date.UTC(2026, 11, 1);
  const stroke = {
    id: newId(),
    drawingId: drawing.id,
    drawnBy: memberId,
    drawnAt: timestampFromMs(drawnAt),
    input: StrokeInput.PENCIL,
    tool: StrokeTool.PEN,
    colour: 0x2a3b4c,
    size: 2,
    samples: new Uint8Array([1, 2, 3]),
  };
  await runInDurableObject(theStore(), (_, { storage: { sql } }) => {
    sql.exec("UPDATE household SET last_seq = last_seq + 1");
    sql.exec(
      `INSERT INTO drawings (id, item_id, space_id, width, height, guides, date, under, seq)
       SELECT ?, nullif(?, ''), ?, ?, ?, ?, ?, ?, last_seq FROM household`,
      ...[drawing.id, itemId, spaceId, drawing.width, drawing.height],
      ...[drawing.guides, drawing.date, drawing.under],
    );
    sql.exec(
      `INSERT INTO strokes (id, drawing_id, drawn_by, drawn_at, input, tool, colour, size, samples)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...[stroke.id, drawing.id, memberId, drawnAt, stroke.input, stroke.tool],
      ...[stroke.colour, stroke.size, stroke.samples.buffer],
    );
  });
  return { drawing, stroke };
}
