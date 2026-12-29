import { currentOccurrence, dayIn, defaultPaint, newId, positionAtEnd } from "@foyer/shared";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { sameZone } from "./time-zone";

/** A change to what the store holds: SQL statements, or a function for one that SQL alone can't make,
 *  such as to what's kept beside the tables. A function must make the same change whenever it
 *  runs. */
export type Migration = string | ((sql: SqlStorage, kv: SyncKvStorage) => void);

/** Changes to what the store holds, numbered by their place from 1. Add new ones at the end, and
 *  never change, reorder or remove one that has been merged. */
export const migrations: readonly Migration[] = [
  (sql) => {
    sql.exec(`
      CREATE TABLE household (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        last_seq INTEGER NOT NULL,
        currency TEXT NOT NULL DEFAULT '',
        paint TEXT NOT NULL,
        set_at TEXT NOT NULL DEFAULT '{}',
        seq INTEGER NOT NULL
      );
      CREATE TABLE members (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        colour TEXT NOT NULL,
        seq INTEGER NOT NULL
      );

      CREATE TABLE items (
        id TEXT PRIMARY KEY,
        parent_id TEXT,
        space_id TEXT NOT NULL,
        position TEXT NOT NULL,
        title TEXT NOT NULL,
        task INTEGER NOT NULL DEFAULT 0,
        starts TEXT NOT NULL DEFAULT '',
        ends TEXT NOT NULL DEFAULT '',
        time_zone TEXT NOT NULL DEFAULT '',
        repeat TEXT NOT NULL DEFAULT '',
        repeat_from INTEGER NOT NULL DEFAULT 0,
        series_id TEXT NOT NULL DEFAULT '',
        occurrence TEXT NOT NULL DEFAULT '',
        icon TEXT NOT NULL DEFAULT '',
        created_by TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        deleted_at INTEGER,
        deleted_by TEXT,
        deletion_id TEXT,
        set_at TEXT NOT NULL DEFAULT '{}',
        seq INTEGER NOT NULL,
        CHECK ((parent_id IS NULL) = (space_id = id))
      );
      CREATE INDEX items_by_seq ON items (seq);
      CREATE INDEX items_by_parent ON items (parent_id);
      CREATE INDEX items_by_space ON items (space_id, seq);
      CREATE INDEX deleted_items ON items (deleted_at) WHERE deleted_at IS NOT NULL;

      CREATE TABLE spaces (
        item_id TEXT PRIMARY KEY REFERENCES items (id),
        kind INTEGER NOT NULL,
        owner_id TEXT REFERENCES members (id),
        shared INTEGER NOT NULL,
        shared_seq INTEGER NOT NULL DEFAULT 0,
        colour TEXT NOT NULL,
        archived INTEGER NOT NULL DEFAULT 0,
        show_done INTEGER NOT NULL DEFAULT 1,
        CHECK (owner_id IS NOT NULL OR shared = 1)
      );
      CREATE UNIQUE INDEX one_inbox_each ON spaces (owner_id) WHERE kind = ${SpaceKind.INBOX};
      CREATE UNIQUE INDEX one_budget ON spaces (kind) WHERE kind = ${SpaceKind.BUDGET};
      CREATE TABLE space_positions (
        member_id TEXT NOT NULL,
        space_id TEXT NOT NULL,
        position TEXT NOT NULL,
        set_at TEXT NOT NULL,
        seq INTEGER NOT NULL,
        PRIMARY KEY (member_id, space_id)
      );

      CREATE TABLE lines (
        id TEXT PRIMARY KEY,
        parent_id TEXT NOT NULL,
        space_id TEXT NOT NULL,
        position TEXT NOT NULL,
        kind INTEGER NOT NULL,
        text TEXT NOT NULL,
        picture_id TEXT,
        width INTEGER,
        height INTEGER,
        budget_kind INTEGER NOT NULL DEFAULT 0,
        created_by TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        deleted_at INTEGER,
        deleted_by TEXT,
        deletion_id TEXT,
        set_at TEXT NOT NULL DEFAULT '{}',
        seq INTEGER NOT NULL
      );
      CREATE INDEX lines_by_seq ON lines (seq);
      CREATE INDEX lines_by_parent ON lines (parent_id);
      CREATE INDEX lines_by_space ON lines (space_id, seq);
      CREATE INDEX lines_by_picture ON lines (picture_id) WHERE picture_id IS NOT NULL;
      CREATE INDEX deleted_lines ON lines (deleted_at) WHERE deleted_at IS NOT NULL;

      CREATE TABLE ticks (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL,
        occurrence TEXT NOT NULL,
        done_by TEXT NOT NULL,
        done_at INTEGER NOT NULL,
        change_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        UNIQUE (item_id, occurrence)
      );
      CREATE INDEX ticks_by_seq ON ticks (seq);
      CREATE TABLE last_ticks (
        item_id TEXT NOT NULL,
        occurrence TEXT NOT NULL,
        at INTEGER NOT NULL,
        change_id TEXT NOT NULL,
        PRIMARY KEY (item_id, occurrence)
      );

      CREATE TABLE budget_items (
        item_id TEXT PRIMARY KEY,
        kind INTEGER NOT NULL,
        amount INTEGER NOT NULL
      );
      CREATE TABLE debt_statements (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL,
        on_day TEXT NOT NULL,
        balance INTEGER NOT NULL,
        rate INTEGER,
        set_by TEXT NOT NULL,
        set_at INTEGER NOT NULL,
        seq INTEGER NOT NULL
      );
      CREATE INDEX debt_statements_by_seq ON debt_statements (seq);
      CREATE INDEX debt_statements_by_item ON debt_statements (item_id);
      CREATE TABLE budget_drafts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        made_by TEXT NOT NULL,
        made_at INTEGER NOT NULL,
        closed_at INTEGER,
        set_at TEXT NOT NULL DEFAULT '{}',
        seq INTEGER NOT NULL
      );
      CREATE TABLE budget_draft_changes (
        id TEXT PRIMARY KEY,
        draft_id TEXT NOT NULL,
        target_id TEXT NOT NULL,
        target TEXT NOT NULL CHECK (target IN ('item', 'line')),
        change INTEGER NOT NULL,
        fields BLOB NOT NULL,
        set_at TEXT NOT NULL,
        seq INTEGER NOT NULL,
        UNIQUE (draft_id, target_id)
      );
      CREATE INDEX budget_draft_changes_by_seq ON budget_draft_changes (seq);
      CREATE TABLE budget_versions (
        id TEXT PRIMARY KEY,
        draft_id TEXT NOT NULL,
        draft_name TEXT NOT NULL,
        made_by TEXT NOT NULL,
        made_at INTEGER NOT NULL,
        plan BLOB NOT NULL,
        seq INTEGER NOT NULL
      );

      CREATE TABLE drawings (
        id TEXT PRIMARY KEY,
        item_id TEXT,
        space_id TEXT NOT NULL,
        width REAL NOT NULL,
        height REAL NOT NULL,
        guides TEXT NOT NULL,
        date TEXT NOT NULL,
        under TEXT NOT NULL,
        seq INTEGER NOT NULL
      );
      CREATE INDEX drawings_by_item ON drawings (item_id);
      CREATE INDEX drawings_by_seq ON drawings (seq);
      CREATE TABLE strokes (
        id TEXT PRIMARY KEY,
        drawing_id TEXT NOT NULL,
        drawn_by TEXT NOT NULL,
        drawn_at INTEGER NOT NULL,
        input INTEGER NOT NULL,
        tool INTEGER NOT NULL,
        colour INTEGER NOT NULL,
        size REAL NOT NULL,
        samples BLOB NOT NULL
      );
      CREATE INDEX strokes_by_drawing ON strokes (drawing_id);

      CREATE TABLE pictures (
        id TEXT PRIMARY KEY,
        uploaded_by TEXT NOT NULL,
        uploaded_at INTEGER NOT NULL,
        picture BLOB NOT NULL,
        thumbnail BLOB NOT NULL
      );

      CREATE TABLE gone (
        kind INTEGER NOT NULL,
        id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        member_id TEXT,
        all_but INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (kind, id, seq)
      );
      CREATE INDEX gone_by_seq ON gone (seq);
      CREATE TABLE changes (
        id TEXT PRIMARY KEY,
        received_at INTEGER NOT NULL,
        seq INTEGER NOT NULL,
        refused TEXT
      );
      CREATE INDEX changes_by_receipt ON changes (received_at)`);

    const budget = newId();
    sql.exec(
      "INSERT INTO household (id, last_seq, paint, seq) VALUES (1, 1, ?, 1)",
      JSON.stringify(defaultPaint),
    );
    sql.exec(
      `INSERT INTO items (id, space_id, position, title, created_by, created_at, seq)
       VALUES (?, ?, '', '', '', 0, 1)`,
      budget,
      budget,
    );
    sql.exec(
      "INSERT INTO spaces (item_id, kind, shared, colour) VALUES (?, ?, 1, 'sage')",
      budget,
      SpaceKind.BUDGET,
    );
  },
  `CREATE TABLE occurrences (
     item_id TEXT NOT NULL,
     occurrence TEXT NOT NULL,
     starts TEXT NOT NULL,
     ends TEXT NOT NULL,
     time_zone TEXT NOT NULL,
     skipped INTEGER NOT NULL,
     at INTEGER NOT NULL,
     change_id TEXT NOT NULL,
     seq INTEGER NOT NULL,
     PRIMARY KEY (item_id, occurrence)
   );
   CREATE INDEX occurrences_by_seq ON occurrences (seq);
   CREATE INDEX items_by_series ON items (series_id, occurrence) WHERE series_id != ''`,
  (sql) => {
    sql.exec("ALTER TABLE household ADD COLUMN generation TEXT NOT NULL DEFAULT ''");
    sql.exec("UPDATE household SET generation = ?", newId());
    sql.exec("CREATE TABLE live_updates (day TEXT PRIMARY KEY, updates INTEGER NOT NULL)");
  },
  `ALTER TABLE household ADD COLUMN google_calendar INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE items ADD COLUMN google_description TEXT NOT NULL DEFAULT '';
   CREATE TABLE google_connections (
     member_id TEXT PRIMARY KEY,
     state INTEGER NOT NULL,
     scopes TEXT NOT NULL,
     refresh_token TEXT NOT NULL,
     access_token TEXT,
     access_token_expires_at INTEGER,
     time_zone TEXT NOT NULL,
     connected_at INTEGER NOT NULL,
     calendar_id TEXT,
     sync_token TEXT,
     read_at INTEGER,
     seq INTEGER NOT NULL
   );
   CREATE TABLE google_copies (
     member_id TEXT NOT NULL,
     item_id TEXT NOT NULL,
     occurrence TEXT NOT NULL,
     event_id TEXT NOT NULL,
     etag TEXT,
     event TEXT,
     over_at INTEGER,
     PRIMARY KEY (member_id, item_id, occurrence)
   );
   CREATE UNIQUE INDEX google_copies_by_event ON google_copies (member_id, event_id);
   CREATE INDEX google_copies_by_item ON google_copies (item_id);
   CREATE INDEX google_copies_over ON google_copies (member_id, over_at) WHERE over_at IS NOT NULL;
   CREATE TABLE google_writes (
     member_id TEXT NOT NULL,
     item_id TEXT NOT NULL,
     version INTEGER NOT NULL,
     tries INTEGER NOT NULL,
     next_attempt_at INTEGER NOT NULL,
     PRIMARY KEY (member_id, item_id)
   );
   CREATE INDEX google_writes_due ON google_writes (member_id, next_attempt_at);
   CREATE TABLE google_revocations (
     refresh_token TEXT PRIMARY KEY,
     member_id TEXT NOT NULL,
     calendar_id TEXT,
     tries INTEGER NOT NULL,
     next_attempt_at INTEGER NOT NULL
   );
   CREATE TABLE other_calendars (
     id TEXT PRIMARY KEY,
     member_id TEXT NOT NULL,
     google_calendar_id TEXT NOT NULL,
     name TEXT NOT NULL,
     busy_only INTEGER NOT NULL,
     read_at INTEGER,
     seq INTEGER NOT NULL,
     UNIQUE (member_id, google_calendar_id)
   );
   CREATE TABLE other_events (
     id TEXT PRIMARY KEY,
     calendar_id TEXT NOT NULL,
     google_event_id TEXT NOT NULL,
     title TEXT NOT NULL,
     starts TEXT NOT NULL,
     ends TEXT NOT NULL,
     time_zone TEXT NOT NULL,
     seq INTEGER NOT NULL,
     UNIQUE (calendar_id, google_event_id)
   );
   CREATE INDEX other_events_by_seq ON other_events (seq)`,
  `CREATE TABLE sign_ins (
     member_id TEXT PRIMARY KEY,
     email TEXT NOT NULL,
     google_subject TEXT NOT NULL UNIQUE
   );
   CREATE TABLE sessions (
     id TEXT PRIMARY KEY,
     token_hash TEXT NOT NULL UNIQUE,
     member_id TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     last_used_at INTEGER NOT NULL
   );
   CREATE INDEX sessions_by_member ON sessions (member_id);
   CREATE TABLE capture_keys (
     id TEXT PRIMARY KEY,
     member_id TEXT NOT NULL UNIQUE,
     token_hash TEXT NOT NULL UNIQUE,
     created_at INTEGER NOT NULL,
     last_used_at INTEGER,
     captures_day TEXT,
     captures INTEGER NOT NULL DEFAULT 0
   )`,
  "ALTER TABLE google_connections ADD COLUMN others_in_month INTEGER NOT NULL DEFAULT 0",
  `UPDATE household SET google_calendar = 1, seq = last_seq + 1, last_seq = last_seq + 1
   WHERE google_calendar = 0`,
  (_, kv) => {
    for (const [key] of [...kv.list({ prefix: "conversion" })]) kv.delete(key);
  },
  `CREATE TABLE connections (
     id TEXT PRIMARY KEY,
     member_id TEXT NOT NULL,
     name TEXT NOT NULL,
     key_hash TEXT NOT NULL UNIQUE,
     time_zone TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     last_used_at INTEGER,
     removed_at INTEGER
   );
   CREATE INDEX connections_by_member ON connections (member_id);
   CREATE TABLE connection_requests (
     code TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     key_hash TEXT NOT NULL UNIQUE,
     expires_at INTEGER NOT NULL,
     declined INTEGER NOT NULL DEFAULT 0
   );
   CREATE TABLE connection_usage (
     day TEXT PRIMARY KEY,
     requests INTEGER NOT NULL,
     rows_written INTEGER NOT NULL,
     rows_read INTEGER NOT NULL
   )`,
  (sql) => {
    const { drawings } = sql
      .exec<{ drawings: number }>("SELECT count(*) AS drawings FROM drawings")
      .one();
    const onlyDrawn = sql
      .exec<{ id: string }>(
        `SELECT items.id FROM items JOIN spaces ON spaces.item_id = items.space_id
         WHERE items.id IN (SELECT item_id FROM drawings) AND items.deleted_at IS NULL
           AND items.parent_id IS NOT NULL AND spaces.kind != ${SpaceKind.BUDGET}
           AND items.title = '' AND items.task = 0 AND items.starts = '' AND items.icon = ''
           AND items.google_description = ''
           AND NOT EXISTS (SELECT 1 FROM items AS inside
             WHERE inside.parent_id = items.id AND inside.deleted_at IS NULL)
           AND NOT EXISTS (SELECT 1 FROM lines
             WHERE lines.parent_id = items.id AND lines.deleted_at IS NULL)
           AND NOT EXISTS (SELECT 1 FROM ticks WHERE ticks.item_id = items.id)
           AND NOT EXISTS (SELECT 1 FROM lines
             WHERE lines.deleted_at IS NULL
               AND instr(lines.text, '](item:' || items.id || ')') > 0)`,
      )
      .toArray()
      .map(({ id }) => id);
    sql.exec("UPDATE household SET last_seq = last_seq + 1, generation = ?", newId());
    sql.exec(
      `UPDATE items SET deleted_at = ?, deleted_by = created_by, deletion_id = ?,
         seq = (SELECT last_seq FROM household)
       WHERE id IN (SELECT value FROM json_each(?))`,
      Date.now(),
      newId(),
      JSON.stringify(onlyDrawn),
    );
    sql.exec("DROP TABLE strokes; DROP TABLE drawings");
    if (drawings > 0) {
      console.log(`Erased ${drawings} drawings, and ${onlyDrawn.length} notes with nothing else.`);
    }
  },
  `CREATE TABLE search_pieces (
     item_id TEXT NOT NULL,
     line_id TEXT NOT NULL,
     source INTEGER NOT NULL,
     fingerprint TEXT NOT NULL,
     model TEXT NOT NULL,
     vector BLOB NOT NULL,
     description TEXT NOT NULL DEFAULT '',
     described_by TEXT NOT NULL DEFAULT '',
     PRIMARY KEY (item_id, line_id, source, fingerprint)
   );
   CREATE INDEX search_pieces_by_line ON search_pieces (line_id) WHERE line_id != '';
   CREATE INDEX search_pieces_by_fingerprint ON search_pieces (fingerprint);
   CREATE TABLE search_waiting (item_id TEXT PRIMARY KEY, first_at INTEGER, last_at INTEGER);
   CREATE TABLE search_units (hour INTEGER PRIMARY KEY, units REAL NOT NULL);
   CREATE INDEX lines_with_pictures ON lines (parent_id) WHERE picture_id IS NOT NULL;

   CREATE TRIGGER search_item_added AFTER INSERT ON items BEGIN
     INSERT INTO search_waiting (item_id) VALUES (new.id)
     ON CONFLICT DO UPDATE SET last_at = NULL;
   END;
   CREATE TRIGGER search_item_changed
   AFTER UPDATE OF title, google_description, deleted_at ON items
   WHEN new.title != old.title OR new.google_description != old.google_description
     OR (new.deleted_at IS NULL AND old.deleted_at IS NOT NULL)
   BEGIN
     INSERT INTO search_waiting (item_id) VALUES (new.id)
     ON CONFLICT DO UPDATE SET last_at = NULL;
   END;
   CREATE TRIGGER search_item_erased AFTER DELETE ON items BEGIN
     DELETE FROM search_pieces WHERE item_id = old.id;
     DELETE FROM search_waiting WHERE item_id = old.id;
   END;

   CREATE TRIGGER search_line_added AFTER INSERT ON lines BEGIN
     INSERT INTO search_waiting (item_id) VALUES (new.parent_id)
     ON CONFLICT DO UPDATE SET last_at = NULL;
   END;
   CREATE TRIGGER search_line_changed AFTER UPDATE OF text, parent_id, deleted_at ON lines
   WHEN new.text != old.text OR new.parent_id != old.parent_id
     OR (new.deleted_at IS NULL) != (old.deleted_at IS NULL)
   BEGIN
     UPDATE search_pieces SET item_id = new.parent_id
     WHERE line_id = new.id AND line_id != '' AND new.picture_id IS NOT NULL;
     INSERT INTO search_waiting (item_id)
     SELECT DISTINCT value FROM json_each(json_array(old.parent_id, new.parent_id)) WHERE true
     ON CONFLICT DO UPDATE SET last_at = NULL;
   END;
   CREATE TRIGGER search_line_erased AFTER DELETE ON lines BEGIN
     DELETE FROM search_pieces WHERE line_id = old.id AND line_id != '';
     INSERT INTO search_waiting (item_id)
     SELECT id FROM items WHERE id = old.parent_id AND old.deleted_at IS NULL
     ON CONFLICT DO UPDATE SET last_at = NULL;
   END;

   CREATE TRIGGER search_picture_added AFTER INSERT ON pictures BEGIN
     INSERT INTO search_waiting (item_id)
     SELECT DISTINCT parent_id FROM lines WHERE picture_id = new.id AND deleted_at IS NULL
     ON CONFLICT DO UPDATE SET last_at = NULL;
   END`,

  "CREATE INDEX lines_with_links ON lines (space_id) WHERE instr(text, '](item:') > 0",

  `CREATE TABLE connection_actions (
     id TEXT PRIMARY KEY,
     connection_id TEXT NOT NULL,
     at INTEGER NOT NULL,
     what TEXT NOT NULL,
     reversal BLOB NOT NULL,
     undone INTEGER NOT NULL DEFAULT 0
   );
   CREATE INDEX connection_actions_in_order ON connection_actions (connection_id, at);
   CREATE TRIGGER connection_erased AFTER DELETE ON connections BEGIN
     DELETE FROM connection_actions WHERE connection_id = old.id;
   END`,

  `ALTER TABLE lines ADD COLUMN words TEXT;
   CREATE INDEX lines_to_read ON lines (picture_id) WHERE picture_id IS NOT NULL AND words IS NULL;
   CREATE TRIGGER search_picture_read AFTER UPDATE OF words ON lines WHEN new.words != '' BEGIN
     INSERT INTO search_waiting (item_id, first_at, last_at) VALUES (new.parent_id, 0, 0)
     ON CONFLICT DO NOTHING;
   END`,

  `CREATE TABLE connection_keys (
     key_hash TEXT PRIMARY KEY,
     connection_id TEXT NOT NULL,
     kind INTEGER NOT NULL,
     expires_at INTEGER,
     given_for TEXT,
     spent_at INTEGER
   );
   CREATE INDEX connection_keys_by_connection ON connection_keys (connection_id);
   INSERT INTO connection_keys (key_hash, connection_id, kind)
     SELECT key_hash, id, 0 FROM connections;
   CREATE TABLE connections_of_apps (
     id TEXT PRIMARY KEY,
     member_id TEXT NOT NULL,
     name TEXT NOT NULL,
     client_id TEXT,
     time_zone TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     last_used_at INTEGER,
     removed_at INTEGER
   );
   INSERT INTO connections_of_apps
     (id, member_id, name, time_zone, created_at, last_used_at, removed_at)
     SELECT id, member_id, name, time_zone, created_at, last_used_at, removed_at FROM connections;
   DROP TABLE connections;
   ALTER TABLE connections_of_apps RENAME TO connections;
   CREATE INDEX connections_by_member ON connections (member_id);
   CREATE TRIGGER connection_erased AFTER DELETE ON connections BEGIN
     DELETE FROM connection_actions WHERE connection_id = old.id;
     DELETE FROM connection_keys WHERE connection_id = old.id;
   END;
   CREATE TABLE connection_codes (
     code_hash TEXT PRIMARY KEY,
     member_id TEXT NOT NULL,
     client_id TEXT NOT NULL,
     name TEXT NOT NULL,
     redirect_uri TEXT NOT NULL,
     code_challenge TEXT NOT NULL,
     time_zone TEXT NOT NULL,
     expires_at INTEGER NOT NULL
   )`,

  (sql) => {
    const home = zoneAtHome(sql);
    if (home === null) return;
    const names = JSON.stringify(zonesOfTimes(sql).filter((zone) => sameZone(zone, home)));
    sql.exec("UPDATE household SET last_seq = last_seq + 1");
    for (const table of ["items", "occurrences"]) {
      sql.exec(
        `UPDATE ${table} SET time_zone = '', seq = (SELECT last_seq FROM household)
         WHERE time_zone IN (SELECT value FROM json_each(?))`,
        names,
      );
    }
  },

  (sql) => {
    sql.exec(`
      CREATE TABLE habits (
        item_id TEXT PRIMARY KEY,
        colour TEXT NOT NULL,
        ended_at INTEGER
      );
      CREATE UNIQUE INDEX one_habits_each ON spaces (owner_id) WHERE kind = ${SpaceKind.HABITS};
      UPDATE household SET last_seq = last_seq + 1`);
    const inboxes = sql
      .exec<{ owner_id: string; created_at: number }>(
        `SELECT spaces.owner_id, items.created_at FROM spaces JOIN items ON items.id = spaces.item_id
         WHERE spaces.kind = ${SpaceKind.INBOX} AND spaces.owner_id NOT IN
           (SELECT owner_id FROM spaces WHERE kind = ${SpaceKind.HABITS})`,
      )
      .toArray();
    for (const { owner_id, created_at } of inboxes) {
      const id = newId();
      sql.exec(
        `INSERT INTO items (id, space_id, position, title, created_by, created_at, seq)
         SELECT ?1, ?1, '', '', ?2, ?3, last_seq FROM household`,
        id,
        owner_id,
        created_at,
      );
      sql.exec(
        "INSERT INTO spaces (item_id, kind, owner_id, shared, colour) VALUES (?, ?, ?, 0, '')",
        id,
        SpaceKind.HABITS,
        owner_id,
      );
    }
  },

  (sql) => {
    sql.exec(`
      ALTER TABLE habits ADD COLUMN puzzle_of TEXT;
      ALTER TABLE habits ADD COLUMN explained TEXT NOT NULL DEFAULT '[]';
      ALTER TABLE ticks ADD COLUMN squares TEXT;
      ALTER TABLE ticks ADD COLUMN slides INTEGER;
      CREATE UNIQUE INDEX one_puzzle_each ON habits (puzzle_of);
      UPDATE household SET last_seq = last_seq + 1`);
    const places = sql
      .exec<{ item_id: string; owner_id: string; created_at: number }>(
        `SELECT spaces.item_id, spaces.owner_id, items.created_at
         FROM spaces JOIN items ON items.id = spaces.item_id
         WHERE spaces.kind = ${SpaceKind.HABITS}`,
      )
      .toArray();
    for (const { item_id, owner_id, created_at } of places) {
      const id = newId();
      sql.exec(
        `INSERT INTO items (id, parent_id, space_id, position, title, created_by, created_at, seq)
         SELECT ?1, ?2, ?2, '', '', ?3, ?4, last_seq FROM household`,
        id,
        item_id,
        owner_id,
        created_at,
      );
      sql.exec(
        "INSERT INTO habits (item_id, colour, puzzle_of) VALUES (?, 'plum', ?)",
        id,
        owner_id,
      );
    }
  },
  `CREATE TABLE google_left_events (
     member_id TEXT NOT NULL,
     event_id TEXT NOT NULL,
     PRIMARY KEY (member_id, event_id)
   );`,
  `ALTER TABLE ticks ADD COLUMN solved TEXT;
   UPDATE ticks SET solved = json_object('squares', squares, 'slides', slides)
     WHERE squares IS NOT NULL;
   ALTER TABLE ticks DROP COLUMN squares;
   ALTER TABLE ticks DROP COLUMN slides;`,

  (sql) => {
    const found = withoutPlace(sql);
    if (found.length === 0) return;
    sql.exec("UPDATE household SET last_seq = last_seq + 1");
    for (const { id, parentId } of found) {
      const taken = sql
        .exec<{ position: string }>(
          `SELECT position FROM items WHERE parent_id = ?1
           UNION ALL SELECT position FROM lines WHERE parent_id = ?1`,
          parentId,
        )
        .toArray();
      sql.exec(
        "UPDATE items SET position = ?, seq = (SELECT last_seq FROM household) WHERE id = ?",
        positionAtEnd(taken.map(({ position }) => position)),
        id,
      );
    }
  },
];

type StoredTimes = { starts: string; ends: string; time_zone: string };

/** What was made on the calendar without a place in its document, by the date each was on when
 *  something was last made in the household. */
function withoutPlace(sql: SqlStorage): { id: string; parentId: string }[] {
  const { now } = sql.exec<{ now: number }>("SELECT max(created_at) AS now FROM items").one();
  const whenOf = ({ starts, ends, time_zone }: StoredTimes) => ({
    when: { starts, ends, timeZone: time_zone },
  });
  const changedOf = (id: string) =>
    sql
      .exec<StoredTimes & { occurrence: string; skipped: number }>(
        "SELECT occurrence, starts, ends, time_zone, skipped FROM occurrences WHERE item_id = ?",
        id,
      )
      .toArray()
      .map(({ occurrence, skipped, ...times }) => ({
        occurrence,
        skipped: skipped !== 0,
        ...(times.starts === "" ? {} : whenOf(times)),
      }));
  return sql
    .exec<
      StoredTimes & {
        id: string;
        parent_id: string;
        task: number;
        repeat: string;
        repeat_from: number;
      }
    >(
      `SELECT id, parent_id, starts, ends, time_zone, task, repeat, repeat_from FROM items
       WHERE position = '' AND parent_id IS NOT NULL
         AND id NOT IN (SELECT item_id FROM habits WHERE puzzle_of IS NOT NULL)
       ORDER BY id`,
    )
    .toArray()
    .map(({ id, parent_id, task, repeat, repeat_from, ...times }) => {
      const item = { task: task !== 0, repeat, repeatFrom: repeat_from, ...whenOf(times) };
      const on = currentOccurrence(item, { changed: changedOf(id) }, dayIn(now, "UTC"), "UTC");
      return { id, parentId: parent_id, starts: on?.when.starts ?? times.starts };
    })
    .sort((one, other) => (one.starts < other.starts ? -1 : one.starts > other.starts ? 1 : 0));
}

function zoneAtHome(sql: SqlStorage): string | null {
  const saved = zonesOfTimes(sql);
  const connected = sql
    .exec<{ time_zone: string }>("SELECT time_zone FROM google_connections ORDER BY connected_at")
    .toArray()
    .map(({ time_zone }) => time_zone);
  const isConnected = (zone: string) => connected.some((each) => sameZone(each, zone));
  return connected.length > 0 ? (saved.find(isConnected) ?? null) : (saved[0] ?? null);
}

function zonesOfTimes(sql: SqlStorage): string[] {
  return sql
    .exec<{ time_zone: string }>(
      `SELECT time_zone FROM
         (SELECT time_zone FROM items UNION ALL SELECT time_zone FROM occurrences)
       WHERE time_zone != '' GROUP BY time_zone ORDER BY count(*) DESC, time_zone`,
    )
    .toArray()
    .map(({ time_zone }) => time_zone);
}

/** Runs, in order, each migration the storage hasn't run yet, up to the one with the number `upTo`,
 *  or all of them, each in its own transaction. One that fails is undone and stops the rest, with an
 *  error that names it by its number. */
export function migrate(storage: DurableObjectStorage, upTo = migrations.length): void {
  const { sql, kv } = storage;
  sql.exec(
    "CREATE TABLE IF NOT EXISTS migrations (number INTEGER PRIMARY KEY, ran_at INTEGER NOT NULL)",
  );
  const { last } = sql
    .exec<{ last: number }>("SELECT coalesce(max(number), 0) AS last FROM migrations")
    .one();
  migrations.slice(last, upTo).forEach((migration, index) => {
    const number = last + index + 1;
    try {
      storage.transactionSync(() => {
        if (typeof migration === "string") sql.exec(migration);
        else migration(sql, kv);
        sql.exec("INSERT INTO migrations (number, ran_at) VALUES (?, ?)", number, Date.now());
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const failed = `Storage change ${number} in apps/server/src/migrations.ts failed`;
      throw new Error(`${failed}: ${reason}`, { cause: error });
    }
  });
}
