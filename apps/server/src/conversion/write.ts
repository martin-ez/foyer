import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { defaultPaint } from "@foyer/shared/documents";
import {
  DrawingSchema,
  StrokeInput,
  StrokeSchema,
  StrokeTool,
} from "@foyer/shared/gen/foyer/documents/v1/ink_pb";
import { insert } from "../documents/act";
import { turnOffForAll } from "../documents/google/access";
import { keepDrawing } from "../documents/ink";
import { nextSeq } from "../documents/spaces";
import type { NewDrawing, NewRows } from "./rows";
import type { TodaysPicture, TodaysStroke } from "./today";

const replaced = [
  ...["household", "members", "spaces", "items", "space_positions", "lines", "ticks"],
  ...["last_ticks", "occurrences", "budget_items", "debt_statements", "budget_drafts"],
  ...["budget_draft_changes", "budget_versions", "drawings", "strokes", "pictures"],
  ...["gone", "changes"],
];

/** Puts a conversion's rows in the new store, in place of everything there, but for ink and
 *  pictures' files. Each row takes its own number, so devices get them a few at a time, and
 *  `generation` tells them to forget what they have. Google Calendar is turned off for everyone. */
export function writeRows(sql: SqlStorage, rows: NewRows, generation: string): void {
  sql.exec("PRAGMA defer_foreign_keys = ON");
  turnOffForAll(sql);
  for (const table of replaced) sql.exec(`DELETE FROM ${table}`);
  let seq = 0;
  const add = (table: string, row: Record<string, SqlStorageValue>) => {
    seq += 1;
    insert(sql, table, { ...row, seq });
  };
  const paint = JSON.stringify(defaultPaint);
  add("household", { id: 1, last_seq: 0, currency: rows.currency, paint, generation });
  for (const member of rows.members) add("members", member);
  for (const { set_at, ...item } of rows.items) {
    add("items", { ...item, set_at: JSON.stringify(set_at) });
  }
  for (const space of rows.spaces) insert(sql, "spaces", space);
  for (const position of rows.positions) add("space_positions", { ...position, set_at: "{}" });
  for (const line of rows.lines) add("lines", line);
  for (const tick of rows.ticks) add("ticks", tick);
  for (const tick of rows.lastTicks) insert(sql, "last_ticks", tick);
  for (const occurrence of rows.occurrences) {
    add("occurrences", { ...occurrence, at: 0, change_id: "" });
  }
  for (const item of rows.budgetItems) insert(sql, "budget_items", item);
  for (const statement of rows.statements) add("debt_statements", statement);
  for (const draft of rows.drafts) add("budget_drafts", draft);
  for (const change of rows.draftChanges) add("budget_draft_changes", { ...change, set_at: "{}" });
  for (const version of rows.versions) add("budget_versions", version);
  sql.exec("UPDATE household SET last_seq = ?", seq);
}

const inputs: Record<TodaysStroke["input"], StrokeInput> = {
  pencil: StrokeInput.PENCIL,
  finger: StrokeInput.FINGER,
  mouse: StrokeInput.MOUSE,
  stylus: StrokeInput.STYLUS,
};
const tools: Record<TodaysStroke["tool"], StrokeTool> = {
  pen: StrokeTool.PEN,
  monoline: StrokeTool.MONOLINE,
};

/** Puts one page's ink in the new store, as the drawing it becomes. */
export function writeInk(sql: SqlStorage, drawing: NewDrawing, strokes: TodaysStroke[]): void {
  const { id, item_id, space_id, width, height, guides, date, under } = drawing;
  const place = { id, itemId: item_id ?? "", spaceId: space_id };
  keepDrawing(
    sql,
    create(DrawingSchema, { ...place, width, height, guides, date, under }),
    strokes.map((stroke) =>
      create(StrokeSchema, {
        id: stroke.id,
        drawingId: id,
        drawnBy: stroke.drawn_by,
        drawnAt: timestampFromMs(stroke.drawn_at),
        input: inputs[stroke.input],
        tool: tools[stroke.tool],
        colour: stroke.colour,
        size: stroke.size,
        samples: new Uint8Array(stroke.samples),
      }),
    ),
    nextSeq(sql),
  );
}

/** Puts one picture's files in the new store. */
export function writePicture(sql: SqlStorage, id: string, files: TodaysPicture): void {
  insert(sql, "pictures", { id, ...files });
}
