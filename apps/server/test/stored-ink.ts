import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { newId } from "@foyer/shared";
import { RowKind } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { finds } from "../src/act";
import { theStore } from "./device";

/** The last storage change of a store that still kept the paper app's ink. */
export const lastStorageChangeWithInk = 9;

/** Where a drawing was: in an item's document, or only in a space, as a calendar page's was. */
export type DrawnOn = { spaceId: string; itemId?: string };

/** A drawing as the store kept it, with its one stroke. */
export function drawnOn({ spaceId, itemId }: DrawnOn) {
  const drawing = {
    id: newId(),
    item_id: itemId ?? null,
    space_id: spaceId,
    width: 700,
    height: 400,
    guides: "dots",
    date: itemId ? "" : "2026-12-22",
    under: "Bins",
    seq: 1,
  };
  const stroke = {
    id: newId(),
    drawing_id: drawing.id,
    drawn_by: newId(),
    drawn_at: Date.UTC(2026, 11, 1),
    input: 1,
    tool: 1,
    colour: 0x2a3b4c,
    size: 2,
    samples: new Uint8Array([1, 2, 3]).buffer,
  };
  return { drawing, stroke };
}

/** Starts the store again as it was after an earlier storage change, with ink in these places, so
 *  that it runs the later ones. */
export async function startAgainFrom(
  storageChange: number,
  places: readonly DrawnOn[] = [],
): Promise<void> {
  await runInDurableObject(theStore(), (_, { storage: { sql } }) => {
    sql.exec("DELETE FROM migrations WHERE number > ?", storageChange);
    dropWhatCameLater(sql);
    sql.exec(`
      CREATE TABLE drawings (
        id TEXT PRIMARY KEY, item_id TEXT, space_id TEXT NOT NULL, width REAL NOT NULL,
        height REAL NOT NULL, guides TEXT NOT NULL, date TEXT NOT NULL, under TEXT NOT NULL,
        seq INTEGER NOT NULL
      );
      CREATE TABLE strokes (
        id TEXT PRIMARY KEY, drawing_id TEXT NOT NULL, drawn_by TEXT NOT NULL,
        drawn_at INTEGER NOT NULL, input INTEGER NOT NULL, tool INTEGER NOT NULL,
        colour INTEGER NOT NULL, size REAL NOT NULL, samples BLOB NOT NULL
      )`);
    for (const { drawing, stroke } of places.map(drawnOn)) {
      for (const [table, row] of Object.entries({ drawings: drawing, strokes: stroke })) {
        const values = Object.values(row);
        sql.exec(`INSERT INTO ${table} VALUES (${values.map(() => "?").join(", ")})`, ...values);
      }
    }
  });
  await evictDurableObject(theStore());
}

function dropWhatCameLater(sql: SqlStorage): void {
  const kept = sql
    .exec<{ type: string; name: string }>(
      `SELECT type, name FROM sqlite_master
       WHERE type = 'trigger' OR (type = 'table' AND name LIKE 'search_%')
         OR name IN ('connection_actions', 'connection_codes', 'connection_keys',
           'google_left_events', 'lines_with_pictures', 'lines_with_links', 'lines_to_read')
       ORDER BY type DESC`,
    )
    .toArray();
  for (const { type, name } of kept) sql.exec(`DROP ${type} ${name}`);
  sql.exec("ALTER TABLE lines DROP COLUMN words");
  sql.exec(`
    UPDATE household SET last_seq = last_seq + 1;
    INSERT INTO gone (kind, id, seq) SELECT ${RowKind.ITEM}, item_id, last_seq
      FROM habits JOIN household WHERE puzzle_of IS NOT NULL;
    DELETE FROM items WHERE id IN (SELECT item_id FROM habits WHERE puzzle_of IS NOT NULL);
    ALTER TABLE ticks DROP COLUMN squares;
    ALTER TABLE ticks DROP COLUMN slides;
    DROP INDEX one_habits_each;
    DROP TABLE habits`);
  if (finds(sql, "SELECT 1 FROM sqlite_master WHERE name = 'connections'")) {
    sql.exec(`ALTER TABLE connections DROP COLUMN client_id;
      ALTER TABLE connections ADD COLUMN key_hash TEXT`);
  }
}
