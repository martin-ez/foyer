import { newId } from "@foyer/shared";
import { isLocalBackend } from "./local";

/** A change to the household's storage: SQL statements, or a function for a change that SQL alone
 *  can't make, such as giving new rows their ids. A function must not call code that may change
 *  later, because it has to make the same change whenever it runs. */
export type Migration = string | ((sql: SqlStorage) => void);

/** Changes to the household's storage, numbered by their position from 1. Add new ones at the end,
 *  and never change, reorder or remove one that has been merged. */
export const householdMigrations: readonly Migration[] = [
  `CREATE TABLE members (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    google_subject TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    joined_at INTEGER NOT NULL
  )`,
  `CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    member_id TEXT NOT NULL REFERENCES members (id),
    created_at INTEGER NOT NULL,
    last_used_at INTEGER NOT NULL
  );
  CREATE INDEX sessions_by_member ON sessions (member_id)`,
  (sql) => {
    sql.exec(`CREATE TABLE spaces (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('inbox', 'personal', 'shared')),
      owner_id TEXT REFERENCES members (id),
      name TEXT,
      created_by TEXT NOT NULL REFERENCES members (id),
      created_at INTEGER NOT NULL,
      CHECK ((owner_id IS NULL) = (kind = 'shared')),
      CHECK ((name IS NULL) = (kind = 'inbox'))
    );
    CREATE UNIQUE INDEX one_inbox_per_member ON spaces (owner_id) WHERE kind = 'inbox'`);

    const now = Date.now();
    const members = sql.exec<{ id: string }>("SELECT id FROM members ORDER BY joined_at").toArray();
    for (const { id } of members) {
      for (const [kind, name] of [
        ["inbox", null],
        ["personal", "Personal"],
      ]) {
        sql.exec(
          "INSERT INTO spaces (id, kind, owner_id, name, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)",
          newId(),
          kind,
          id,
          name,
          id,
          now,
        );
      }
    }
  },
  (sql) => {
    sql.exec(`CREATE TABLE household (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      seq INTEGER NOT NULL
    );
    ALTER TABLE members ADD COLUMN seq INTEGER NOT NULL DEFAULT 0;
    CREATE INDEX members_by_seq ON members (seq);
    ALTER TABLE spaces ADD COLUMN seq INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE spaces ADD COLUMN name_at INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE spaces ADD COLUMN name_change_id TEXT NOT NULL DEFAULT '';
    CREATE INDEX spaces_by_seq ON spaces (seq);
    CREATE TABLE tombstones (
      kind TEXT NOT NULL,
      id TEXT NOT NULL,
      visible_to TEXT REFERENCES members (id),
      seq INTEGER NOT NULL,
      PRIMARY KEY (kind, id)
    );
    CREATE INDEX tombstones_by_seq ON tombstones (seq);
    CREATE TABLE changes (
      id TEXT PRIMARY KEY,
      member_id TEXT NOT NULL REFERENCES members (id),
      seq INTEGER,
      refused TEXT,
      received_at INTEGER NOT NULL,
      CHECK ((seq IS NULL) != (refused IS NULL))
    );
    CREATE INDEX changes_by_received_at ON changes (received_at)`);

    let seq = 0;
    const members = sql.exec<{ id: string }>("SELECT id FROM members ORDER BY joined_at, id");
    for (const { id } of members.toArray()) {
      sql.exec("UPDATE members SET seq = ? WHERE id = ?", ++seq, id);
    }
    const spaces = sql.exec<{ id: string }>("SELECT id FROM spaces ORDER BY created_at, id");
    for (const { id } of spaces.toArray()) {
      sql.exec("UPDATE spaces SET seq = ?, name_at = created_at WHERE id = ?", ++seq, id);
    }
    sql.exec("INSERT INTO household (id, seq) VALUES (1, ?)", seq);
  },
  `CREATE TABLE pages (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('month', 'week', 'day', 'space', 'item')),
    space_id TEXT REFERENCES spaces (id),
    number INTEGER,
    item_id TEXT,
    width REAL NOT NULL CHECK (width > 0),
    height REAL NOT NULL CHECK (height > 0),
    created_by TEXT NOT NULL REFERENCES members (id),
    created_at INTEGER NOT NULL,
    seq INTEGER NOT NULL,
    CHECK ((space_id IS NULL) = (kind != 'space')),
    CHECK ((number IS NULL) = (kind != 'space')),
    CHECK ((item_id IS NULL) = (kind != 'item'))
  );
  CREATE INDEX pages_by_seq ON pages (seq)`,
  `CREATE TABLE live_points (
    day TEXT PRIMARY KEY,
    points INTEGER NOT NULL
  )`,
  `CREATE TABLE items (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('task', 'event', 'note')),
    space_id TEXT NOT NULL REFERENCES spaces (id),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    date TEXT,
    created_by TEXT NOT NULL REFERENCES members (id),
    created_at INTEGER NOT NULL,
    seq INTEGER NOT NULL,
    space_at INTEGER NOT NULL,
    space_change_id TEXT NOT NULL,
    title_at INTEGER NOT NULL,
    title_change_id TEXT NOT NULL,
    description_at INTEGER NOT NULL,
    description_change_id TEXT NOT NULL,
    date_at INTEGER NOT NULL,
    date_change_id TEXT NOT NULL
  );
  CREATE INDEX items_by_seq ON items (seq);
  CREATE INDEX items_by_space ON items (space_id);
  CREATE TABLE stickers (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL REFERENCES pages (id),
    x REAL NOT NULL,
    y REAL NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('task', 'event', 'note')),
    item_id TEXT NOT NULL REFERENCES items (id),
    placed_at INTEGER NOT NULL,
    placed_change_id TEXT NOT NULL,
    placed_by TEXT NOT NULL REFERENCES members (id),
    seq INTEGER NOT NULL
  );
  CREATE INDEX stickers_by_seq ON stickers (seq);
  CREATE INDEX stickers_by_page ON stickers (page_id);
  CREATE INDEX stickers_by_item ON stickers (item_id)`,
  `CREATE TABLE hidden_rows (
    kind TEXT NOT NULL,
    id TEXT NOT NULL,
    member_id TEXT NOT NULL REFERENCES members (id),
    seq INTEGER NOT NULL,
    PRIMARY KEY (kind, id, member_id)
  );
  CREATE INDEX hidden_rows_by_seq ON hidden_rows (seq)`,
  `CREATE TABLE completions (
    id TEXT PRIMARY KEY,
    item_id TEXT NOT NULL REFERENCES items (id),
    occurrence TEXT NOT NULL,
    done_at INTEGER NOT NULL,
    done_by TEXT NOT NULL REFERENCES members (id),
    seq INTEGER NOT NULL,
    UNIQUE (item_id, occurrence)
  );
  CREATE INDEX completions_by_seq ON completions (seq);
  CREATE TABLE last_ticks (
    item_id TEXT NOT NULL REFERENCES items (id),
    occurrence TEXT NOT NULL,
    at INTEGER NOT NULL,
    change_id TEXT NOT NULL,
    PRIMARY KEY (item_id, occurrence)
  );
  CREATE INDEX pages_by_item ON pages (item_id) WHERE item_id IS NOT NULL`,
  `ALTER TABLE items ADD COLUMN repeat TEXT;
  ALTER TABLE items ADD COLUMN repeat_from TEXT CHECK (repeat_from IN ('schedule', 'completion'));
  ALTER TABLE items ADD COLUMN repeat_at INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE items ADD COLUMN repeat_change_id TEXT NOT NULL DEFAULT '';
  ALTER TABLE completions ADD COLUMN tick_change_id TEXT`,
  `ALTER TABLE items ADD COLUMN parent_id TEXT;
  ALTER TABLE items ADD COLUMN parent_at INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE items ADD COLUMN parent_change_id TEXT NOT NULL DEFAULT '';
  CREATE INDEX items_by_parent ON items (parent_id) WHERE parent_id IS NOT NULL`,
  `CREATE TABLE capture_keys (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL UNIQUE REFERENCES members (id),
    token_hash TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    last_used_at INTEGER
  )`,
  `CREATE TABLE google_connections (
    member_id TEXT PRIMARY KEY REFERENCES members (id),
    refresh_token TEXT NOT NULL,
    scope TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('connected', 'needs_reconnecting')),
    time_zone TEXT NOT NULL,
    connected_at INTEGER NOT NULL,
    access_token TEXT,
    access_token_expires_at INTEGER,
    seq INTEGER NOT NULL
  );
  CREATE INDEX google_connections_by_seq ON google_connections (seq);
  CREATE TABLE space_calendars (
    space_id TEXT PRIMARY KEY REFERENCES spaces (id),
    member_id TEXT NOT NULL REFERENCES members (id),
    google_calendar_id TEXT NOT NULL,
    name_in_google TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX space_calendars_by_member ON space_calendars (member_id)`,
  `PRAGMA defer_foreign_keys = on;
  CREATE TABLE old_items AS SELECT * FROM items;
  DROP TABLE items;
  CREATE TABLE items (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('task', 'event', 'note')),
    space_id TEXT NOT NULL REFERENCES spaces (id),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    date TEXT,
    created_by TEXT REFERENCES members (id),
    created_at INTEGER NOT NULL,
    seq INTEGER NOT NULL,
    space_at INTEGER NOT NULL,
    space_change_id TEXT NOT NULL,
    title_at INTEGER NOT NULL,
    title_change_id TEXT NOT NULL,
    description_at INTEGER NOT NULL,
    description_change_id TEXT NOT NULL,
    date_at INTEGER NOT NULL,
    date_change_id TEXT NOT NULL,
    repeat TEXT,
    repeat_from TEXT CHECK (repeat_from IN ('schedule', 'completion')),
    repeat_at INTEGER NOT NULL DEFAULT 0,
    repeat_change_id TEXT NOT NULL DEFAULT '',
    parent_id TEXT,
    parent_at INTEGER NOT NULL DEFAULT 0,
    parent_change_id TEXT NOT NULL DEFAULT '',
    starts_on TEXT,
    ends_on TEXT,
    starts_at INTEGER,
    ends_at INTEGER,
    time_at INTEGER NOT NULL DEFAULT 0,
    time_change_id TEXT NOT NULL DEFAULT '',
    CHECK (created_by IS NOT NULL OR kind = 'event'),
    CHECK ((starts_on IS NULL) = (ends_on IS NULL)),
    CHECK ((starts_at IS NULL) = (ends_at IS NULL)),
    CHECK ((kind = 'event') = ((starts_on IS NULL) != (starts_at IS NULL)))
  );
  INSERT INTO items (id, kind, space_id, title, description, date, created_by, created_at, seq,
    space_at, space_change_id, title_at, title_change_id, description_at, description_change_id,
    date_at, date_change_id, repeat, repeat_from, repeat_at, repeat_change_id, parent_id, parent_at,
    parent_change_id)
  SELECT id, kind, space_id, title, description, date, created_by, created_at, seq,
    space_at, space_change_id, title_at, title_change_id, description_at, description_change_id,
    date_at, date_change_id, repeat, repeat_from, repeat_at, repeat_change_id, parent_id, parent_at,
    parent_change_id
  FROM old_items;
  DROP TABLE old_items;
  CREATE INDEX items_by_seq ON items (seq);
  CREATE INDEX items_by_space ON items (space_id);
  CREATE INDEX items_by_parent ON items (parent_id) WHERE parent_id IS NOT NULL;
  ALTER TABLE space_calendars ADD COLUMN time_zone TEXT NOT NULL DEFAULT 'UTC';
  UPDATE space_calendars SET time_zone = coalesce(
    (SELECT time_zone FROM google_connections
     WHERE google_connections.member_id = space_calendars.member_id),
    'UTC');
  ALTER TABLE space_calendars ADD COLUMN sync_token TEXT;
  ALTER TABLE space_calendars ADD COLUMN read_at INTEGER;
  ALTER TABLE space_calendars ADD COLUMN lost_at INTEGER;
  CREATE UNIQUE INDEX space_calendars_by_google_id ON space_calendars (google_calendar_id);
  CREATE TABLE google_events (
    item_id TEXT PRIMARY KEY,
    google_calendar_id TEXT NOT NULL,
    google_event_id TEXT NOT NULL,
    etag TEXT,
    fields TEXT,
    UNIQUE (google_calendar_id, google_event_id)
  );
  CREATE TABLE google_event_writes (
    item_id TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    tries INTEGER NOT NULL,
    next_attempt_at INTEGER NOT NULL
  );
  CREATE TABLE google_event_removals (
    google_calendar_id TEXT NOT NULL,
    google_event_id TEXT NOT NULL,
    tries INTEGER NOT NULL,
    next_attempt_at INTEGER NOT NULL,
    PRIMARY KEY (google_calendar_id, google_event_id)
  )`,
  `ALTER TABLE stickers ADD COLUMN occurrence TEXT;
  CREATE TABLE household_jobs (name TEXT PRIMARY KEY);
  INSERT INTO household_jobs (name) VALUES ('place calendar stickers')`,
  `ALTER TABLE items ADD COLUMN time TEXT;
  INSERT OR IGNORE INTO household_jobs (name) VALUES ('place calendar stickers')`,
  `ALTER TABLE items ADD COLUMN series_id TEXT;
  CREATE INDEX items_by_series ON items (series_id) WHERE series_id IS NOT NULL;
  CREATE TABLE google_series (
    google_calendar_id TEXT NOT NULL,
    google_event_id TEXT NOT NULL,
    series_id TEXT NOT NULL UNIQUE,
    made_until INTEGER,
    PRIMARY KEY (google_calendar_id, google_event_id)
  );
  UPDATE space_calendars SET sync_token = NULL`,
  `CREATE TABLE text_groups (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL REFERENCES pages (id),
    x REAL NOT NULL,
    y REAL NOT NULL,
    width REAL NOT NULL CHECK (width > 0),
    placed_at INTEGER NOT NULL,
    placed_change_id TEXT NOT NULL,
    placed_by TEXT NOT NULL REFERENCES members (id),
    width_at INTEGER NOT NULL,
    width_change_id TEXT NOT NULL,
    created_by TEXT NOT NULL REFERENCES members (id),
    created_at INTEGER NOT NULL,
    seq INTEGER NOT NULL
  );
  CREATE INDEX text_groups_by_seq ON text_groups (seq);
  CREATE INDEX text_groups_by_page ON text_groups (page_id);
  CREATE TABLE text_blocks (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES text_groups (id),
    block_order TEXT NOT NULL,
    order_at INTEGER NOT NULL,
    order_change_id TEXT NOT NULL,
    markdown TEXT NOT NULL,
    markdown_at INTEGER NOT NULL,
    markdown_change_id TEXT NOT NULL,
    created_by TEXT NOT NULL REFERENCES members (id),
    created_at INTEGER NOT NULL,
    seq INTEGER NOT NULL
  );
  CREATE INDEX text_blocks_by_seq ON text_blocks (seq);
  CREATE INDEX text_blocks_by_group ON text_blocks (group_id)`,
  `ALTER TABLE capture_keys ADD COLUMN captures_day TEXT;
  ALTER TABLE capture_keys ADD COLUMN captures INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE spaces ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE spaces ADD COLUMN archived_at INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE spaces ADD COLUMN archived_change_id TEXT NOT NULL DEFAULT ''`,
  `CREATE TABLE strokes (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL REFERENCES pages (id),
    drawn_at INTEGER NOT NULL,
    drawn_by TEXT NOT NULL REFERENCES members (id),
    input TEXT NOT NULL CHECK (input IN ('pencil', 'finger', 'mouse', 'stylus')),
    tool TEXT NOT NULL CHECK (tool IN ('pen', 'monoline')),
    colour INTEGER NOT NULL,
    size REAL NOT NULL CHECK (size > 0),
    samples BLOB,
    seq INTEGER NOT NULL
  );
  CREATE INDEX strokes_by_page ON strokes (page_id, seq)`,
  `DROP INDEX stickers_by_page;
  CREATE INDEX stickers_by_page ON stickers (page_id, occurrence)`,
  (sql) => {
    sql.exec(`ALTER TABLE spaces ADD COLUMN colour TEXT NOT NULL DEFAULT '';
    ALTER TABLE spaces ADD COLUMN colour_at INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE spaces ADD COLUMN colour_change_id TEXT NOT NULL DEFAULT ''`);

    const palette = ["terracotta", "sage", "berry", "slate", "ochre", "plum", "teal", "moss"];
    type Coloured = { id: string; archived: number; created_at: number };
    const colourOf = new Map<string, string>();
    const give = (space: Coloured, seen: Coloured[]) => {
      const uses = new Map(palette.map((colour) => [colour, 0]));
      for (const other of seen) {
        const colour = colourOf.get(other.id);
        if (colour !== undefined && other.archived === 0) {
          uses.set(colour, (uses.get(colour) ?? 0) + 1);
        }
      }
      let chosen = palette[0] ?? "";
      for (const colour of palette) {
        if ((uses.get(colour) ?? 0) < (uses.get(chosen) ?? 0)) chosen = colour;
      }
      colourOf.set(space.id, chosen);
      const seq = sql
        .exec<{ seq: number }>("UPDATE household SET seq = seq + 1 RETURNING seq")
        .one().seq;
      sql.exec(
        "UPDATE spaces SET colour = ?, colour_at = created_at, seq = ? WHERE id = ?",
        chosen,
        seq,
        space.id,
      );
    };
    const spacesWhere = (where: string, ...values: string[]) =>
      sql
        .exec<Coloured>(
          `SELECT id, archived, created_at FROM spaces WHERE ${where} ORDER BY created_at, id`,
          ...values,
        )
        .toArray();

    const shared = spacesWhere("kind = 'shared'");
    for (const space of shared) give(space, shared);
    const members = sql.exec<{ id: string }>("SELECT id FROM members ORDER BY joined_at, id");
    for (const { id } of members.toArray()) {
      const personal = spacesWhere("kind = 'personal' AND owner_id = ?", id);
      for (const space of personal) give(space, [...shared, ...personal]);
    }
  },
  (sql) => {
    sql.exec("ALTER TABLE stickers ADD COLUMN height REAL NOT NULL DEFAULT 0");
    sql.exec("INSERT OR IGNORE INTO household_jobs (name) VALUES ('place calendar stickers')");
    const pages = "SELECT id FROM pages WHERE kind IN ('week', 'month')";
    const groups = `SELECT id FROM text_groups WHERE page_id IN (${pages})`;
    const stickers = `SELECT id FROM stickers WHERE page_id IN (${pages})
      OR (occurrence IS NOT NULL AND kind = 'task'
        AND item_id IN (SELECT id FROM items WHERE time IS NULL))`;
    const gone = sql
      .exec<{ gone: number }>(`SELECT EXISTS (${pages} UNION ALL ${stickers}) AS gone`)
      .one().gone;
    if (!gone) return;
    const seq = sql
      .exec<{ seq: number }>("UPDATE household SET seq = seq + 1 RETURNING seq")
      .one().seq;
    const bury = (kind: string, ids: string) =>
      sql.exec(
        `INSERT OR REPLACE INTO tombstones (kind, id, visible_to, seq)
         SELECT ?, id, NULL, ? FROM (${ids})`,
        kind,
        seq,
      );
    bury("sticker", stickers);
    sql.exec(`DELETE FROM stickers WHERE id IN (${stickers})`);
    bury("text_block", `SELECT id FROM text_blocks WHERE group_id IN (${groups})`);
    sql.exec(`DELETE FROM text_blocks WHERE group_id IN (${groups})`);
    bury("text_group", groups);
    sql.exec(`DELETE FROM text_groups WHERE id IN (${groups})`);
    sql.exec(`DELETE FROM strokes WHERE page_id IN (${pages})`);
    bury("page", pages);
    sql.exec(`DELETE FROM pages WHERE id IN (${pages})`);
  },
  (sql) => {
    sql.exec(`ALTER TABLE items ADD COLUMN position TEXT NOT NULL DEFAULT '';
    ALTER TABLE items ADD COLUMN position_at INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE items ADD COLUMN position_change_id TEXT NOT NULL DEFAULT ''`);

    type Spot = { page: number; y: number; x: number };
    const compare = (a: Spot, b: Spot) => a.page - b.page || a.y - b.y || a.x - b.x;
    const spots = new Map<string, Spot>();
    const keep = (itemId: string, spot: Spot) => {
      const known = spots.get(itemId);
      if (!known || compare(spot, known) < 0) spots.set(itemId, spot);
    };
    const onSpacePages = sql.exec<{ item_id: string; number: number; y: number; x: number }>(
      `SELECT stickers.item_id, pages.number, stickers.y, stickers.x
       FROM stickers JOIN pages ON pages.id = stickers.page_id
       JOIN items ON items.id = stickers.item_id
       WHERE pages.kind = 'space' AND pages.space_id = items.space_id AND items.parent_id IS NULL`,
    );
    for (const { item_id, number, y, x } of onSpacePages.toArray()) {
      keep(item_id, { page: number, y, x });
    }
    const onParents = sql.exec<{ item_id: string; y: number; x: number }>(
      `SELECT stickers.item_id, stickers.y, stickers.x
       FROM stickers JOIN items ON items.id = stickers.item_id
       WHERE items.parent_id IS NOT NULL AND stickers.page_id = 'item:' || items.parent_id`,
    );
    for (const { item_id, y, x } of onParents.toArray()) keep(item_id, { page: 0, y, x });

    const digits = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    const after = (position: string) => {
      const last = position.charAt(position.length - 1);
      if (last === "z") return `${position}1`;
      return position.slice(0, -1) + digits.charAt(digits.indexOf(last) + 1);
    };
    const lists = new Map<string, string[]>();
    const items = sql.exec<{ id: string; space_id: string; parent_id: string | null }>(
      "SELECT id, space_id, parent_id FROM items ORDER BY id",
    );
    for (const { id, space_id, parent_id } of items.toArray()) {
      const list = `${space_id} ${parent_id ?? ""}`;
      lists.set(list, [...(lists.get(list) ?? []), id]);
    }
    for (const ids of lists.values()) {
      const inOrder = ids.sort((a, b) => {
        const spotA = spots.get(a);
        const spotB = spots.get(b);
        if (spotA && spotB) {
          const bySpot = compare(spotA, spotB);
          if (bySpot !== 0) return bySpot;
        } else if (spotA || spotB) {
          return spotA ? -1 : 1;
        }
        return a < b ? -1 : 1;
      });
      let position = "V";
      for (const id of inOrder) {
        const seq = sql
          .exec<{ seq: number }>("UPDATE household SET seq = seq + 1 RETURNING seq")
          .one().seq;
        sql.exec("UPDATE items SET position = ?, seq = ? WHERE id = ?", position, seq, id);
        position = after(position);
      }
    }

    const pages = "SELECT id FROM pages WHERE kind = 'space'";
    const gone = sql.exec<{ gone: number }>(`SELECT EXISTS (${pages}) AS gone`).one().gone;
    if (!gone) return;
    const seq = sql
      .exec<{ seq: number }>("UPDATE household SET seq = seq + 1 RETURNING seq")
      .one().seq;
    const bury = (kind: string, ids: string) =>
      sql.exec(
        `INSERT OR REPLACE INTO tombstones (kind, id, visible_to, seq)
         SELECT ?, id, (SELECT owner_id FROM spaces WHERE spaces.id = space_id), ?
         FROM (${ids})`,
        kind,
        seq,
      );
    const stickers = `SELECT stickers.id, pages.space_id FROM stickers
      JOIN pages ON pages.id = stickers.page_id WHERE pages.kind = 'space'`;
    const groups = `SELECT text_groups.id, pages.space_id FROM text_groups
      JOIN pages ON pages.id = text_groups.page_id WHERE pages.kind = 'space'`;
    bury("sticker", stickers);
    sql.exec(`DELETE FROM stickers WHERE id IN (SELECT id FROM (${stickers}))`);
    bury(
      "text_block",
      `SELECT text_blocks.id, groups.space_id FROM text_blocks
       JOIN (${groups}) AS groups ON groups.id = text_blocks.group_id`,
    );
    sql.exec(`DELETE FROM text_blocks WHERE group_id IN (SELECT id FROM (${groups}))`);
    bury("text_group", groups);
    sql.exec(`DELETE FROM text_groups WHERE id IN (SELECT id FROM (${groups}))`);
    sql.exec(`DELETE FROM strokes WHERE page_id IN (${pages})`);
    bury("page", "SELECT id, space_id FROM pages WHERE kind = 'space'");
    sql.exec(`DELETE FROM pages WHERE kind = 'space'`);
  },
  (sql) => {
    sql.exec("ALTER TABLE pages ADD COLUMN changed_at INTEGER");
    const times = `SELECT page_id, drawn_at AS at FROM strokes
      UNION ALL SELECT page_id, placed_at FROM stickers
      UNION ALL SELECT page_id, max(placed_at, width_at, created_at) FROM text_groups
      UNION ALL SELECT text_groups.page_id,
        max(text_blocks.order_at, text_blocks.markdown_at, text_blocks.created_at)
      FROM text_blocks JOIN text_groups ON text_groups.id = text_blocks.group_id`;
    const written = sql
      .exec<{ written: number }>(`SELECT EXISTS (${times}) AS written`)
      .one().written;
    if (!written) return;
    const seq = sql
      .exec<{ seq: number }>("UPDATE household SET seq = seq + 1 RETURNING seq")
      .one().seq;
    sql.exec(
      `UPDATE pages SET seq = ?,
         changed_at = (SELECT max(at) FROM (${times}) AS written WHERE page_id = pages.id)
       WHERE id IN (SELECT page_id FROM (${times}))`,
      seq,
    );
  },
  `ALTER TABLE pages ADD COLUMN guides TEXT NOT NULL DEFAULT 'blank';
  ALTER TABLE pages ADD COLUMN guides_at INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE pages ADD COLUMN guides_change_id TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE household ADD COLUMN generation TEXT NOT NULL DEFAULT ''`,
  `CREATE TABLE google_revocations (
    refresh_token TEXT PRIMARY KEY,
    tries INTEGER NOT NULL,
    next_attempt_at INTEGER NOT NULL
  )`,
  `CREATE TABLE other_calendars (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL REFERENCES members (id),
    google_calendar_id TEXT NOT NULL,
    name TEXT NOT NULL,
    busy_only INTEGER NOT NULL,
    read_at INTEGER,
    seq INTEGER NOT NULL,
    UNIQUE (member_id, google_calendar_id)
  );
  CREATE INDEX other_calendars_by_seq ON other_calendars (seq);
  CREATE TABLE other_events (
    id TEXT PRIMARY KEY,
    calendar_id TEXT NOT NULL REFERENCES other_calendars (id),
    google_event_id TEXT NOT NULL,
    title TEXT NOT NULL,
    starts_on TEXT,
    ends_on TEXT,
    starts_at INTEGER,
    ends_at INTEGER,
    seq INTEGER NOT NULL,
    UNIQUE (calendar_id, google_event_id),
    CHECK ((starts_on IS NULL) = (ends_on IS NULL)),
    CHECK ((starts_at IS NULL) = (ends_at IS NULL)),
    CHECK ((starts_on IS NULL) != (starts_at IS NULL))
  );
  CREATE INDEX other_events_by_seq ON other_events (seq)`,
  (sql) => {
    sql.exec(`ALTER TABLE spaces ADD COLUMN show_done INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE spaces ADD COLUMN show_done_at INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE spaces ADD COLUMN show_done_change_id TEXT NOT NULL DEFAULT ''`);
    const spaces = sql.exec<{ spaces: number }>("SELECT EXISTS (SELECT 1 FROM spaces) AS spaces");
    if (!spaces.one().spaces) return;
    const seq = sql
      .exec<{ seq: number }>("UPDATE household SET seq = seq + 1 RETURNING seq")
      .one().seq;
    sql.exec("UPDATE spaces SET seq = ?", seq);
  },
  `CREATE TABLE list_lines (
    id TEXT PRIMARY KEY,
    space_id TEXT NOT NULL REFERENCES spaces (id),
    parent_id TEXT,
    position TEXT NOT NULL,
    place_at INTEGER NOT NULL,
    place_change_id TEXT NOT NULL,
    markdown TEXT NOT NULL,
    markdown_at INTEGER NOT NULL,
    markdown_change_id TEXT NOT NULL,
    created_by TEXT NOT NULL REFERENCES members (id),
    created_at INTEGER NOT NULL,
    seq INTEGER NOT NULL
  );
  CREATE INDEX list_lines_by_seq ON list_lines (seq);
  CREATE INDEX list_lines_by_space ON list_lines (space_id, parent_id);
  CREATE INDEX list_lines_by_parent ON list_lines (parent_id) WHERE parent_id IS NOT NULL`,
  (sql) => {
    sql.exec(
      "INSERT OR IGNORE INTO household_jobs (name) VALUES ('move task descriptions into documents')",
    );
    const pages = `SELECT pages.id, items.space_id FROM pages
      JOIN items ON items.id = pages.item_id
      WHERE pages.kind = 'item' AND items.kind IN ('task', 'event')`;
    const gone = sql.exec<{ gone: number }>(`SELECT EXISTS (${pages}) AS gone`).one().gone;
    if (!gone) return;
    const seq = sql
      .exec<{ seq: number }>("UPDATE household SET seq = seq + 1 RETURNING seq")
      .one().seq;
    const bury = (kind: string, ids: string) =>
      sql.exec(
        `INSERT OR REPLACE INTO tombstones (kind, id, visible_to, seq)
         SELECT ?, id, (SELECT owner_id FROM spaces WHERE spaces.id = space_id), ?
         FROM (${ids})`,
        kind,
        seq,
      );
    const stickers = `SELECT stickers.id, bodies.space_id FROM stickers
      JOIN (${pages}) AS bodies ON bodies.id = stickers.page_id`;
    const groups = `SELECT text_groups.id, bodies.space_id FROM text_groups
      JOIN (${pages}) AS bodies ON bodies.id = text_groups.page_id`;
    bury("sticker", stickers);
    sql.exec(`DELETE FROM stickers WHERE id IN (SELECT id FROM (${stickers}))`);
    bury(
      "text_block",
      `SELECT text_blocks.id, groups.space_id FROM text_blocks
       JOIN (${groups}) AS groups ON groups.id = text_blocks.group_id`,
    );
    sql.exec(`DELETE FROM text_blocks WHERE group_id IN (SELECT id FROM (${groups}))`);
    bury("text_group", groups);
    sql.exec(`DELETE FROM text_groups WHERE id IN (SELECT id FROM (${groups}))`);
    sql.exec(`DELETE FROM strokes WHERE page_id IN (SELECT id FROM (${pages}))`);
    bury("page", pages);
    sql.exec(`DELETE FROM pages WHERE id IN (SELECT id FROM (${pages}))`);
  },
  (sql) => {
    sql.exec(`PRAGMA defer_foreign_keys = on;
    CREATE TABLE old_spaces AS SELECT * FROM spaces;
    DROP TABLE spaces;
    CREATE TABLE spaces (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('inbox', 'personal', 'shared', 'budget')),
      owner_id TEXT REFERENCES members (id),
      name TEXT,
      created_by TEXT REFERENCES members (id),
      created_at INTEGER NOT NULL,
      seq INTEGER NOT NULL DEFAULT 0,
      name_at INTEGER NOT NULL DEFAULT 0,
      name_change_id TEXT NOT NULL DEFAULT '',
      archived INTEGER NOT NULL DEFAULT 0,
      archived_at INTEGER NOT NULL DEFAULT 0,
      archived_change_id TEXT NOT NULL DEFAULT '',
      colour TEXT NOT NULL DEFAULT '',
      colour_at INTEGER NOT NULL DEFAULT 0,
      colour_change_id TEXT NOT NULL DEFAULT '',
      show_done INTEGER NOT NULL DEFAULT 1,
      show_done_at INTEGER NOT NULL DEFAULT 0,
      show_done_change_id TEXT NOT NULL DEFAULT '',
      CHECK ((owner_id IS NULL) = (kind IN ('shared', 'budget'))),
      CHECK ((name IS NULL) = (kind = 'inbox')),
      CHECK ((created_by IS NULL) = (kind = 'budget')),
      CHECK (kind != 'budget' OR archived = 0)
    );
    INSERT INTO spaces (id, kind, owner_id, name, created_by, created_at, seq, name_at,
      name_change_id, archived, archived_at, archived_change_id, colour, colour_at,
      colour_change_id, show_done, show_done_at, show_done_change_id)
    SELECT id, kind, owner_id, name, created_by, created_at, seq, name_at, name_change_id,
      archived, archived_at, archived_change_id, colour, colour_at, colour_change_id, show_done,
      show_done_at, show_done_change_id
    FROM old_spaces;
    DROP TABLE old_spaces;
    CREATE UNIQUE INDEX one_inbox_per_member ON spaces (owner_id) WHERE kind = 'inbox';
    CREATE UNIQUE INDEX one_budget ON spaces (kind) WHERE kind = 'budget';
    CREATE INDEX spaces_by_seq ON spaces (seq);
    CREATE TABLE old_items AS SELECT * FROM items;
    DROP TABLE items;
    CREATE TABLE items (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('task', 'event', 'note', 'budget')),
      space_id TEXT NOT NULL REFERENCES spaces (id),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      date TEXT,
      created_by TEXT REFERENCES members (id),
      created_at INTEGER NOT NULL,
      seq INTEGER NOT NULL,
      space_at INTEGER NOT NULL,
      space_change_id TEXT NOT NULL,
      title_at INTEGER NOT NULL,
      title_change_id TEXT NOT NULL,
      description_at INTEGER NOT NULL,
      description_change_id TEXT NOT NULL,
      date_at INTEGER NOT NULL,
      date_change_id TEXT NOT NULL,
      repeat TEXT,
      repeat_from TEXT CHECK (repeat_from IN ('schedule', 'completion')),
      repeat_at INTEGER NOT NULL DEFAULT 0,
      repeat_change_id TEXT NOT NULL DEFAULT '',
      parent_id TEXT,
      parent_at INTEGER NOT NULL DEFAULT 0,
      parent_change_id TEXT NOT NULL DEFAULT '',
      starts_on TEXT,
      ends_on TEXT,
      starts_at INTEGER,
      ends_at INTEGER,
      time_at INTEGER NOT NULL DEFAULT 0,
      time_change_id TEXT NOT NULL DEFAULT '',
      time TEXT,
      series_id TEXT,
      position TEXT NOT NULL DEFAULT '',
      position_at INTEGER NOT NULL DEFAULT 0,
      position_change_id TEXT NOT NULL DEFAULT '',
      budget_kind TEXT CHECK (budget_kind IN ('income', 'expense', 'debt', 'subscription', 'budget')),
      budget_kind_at INTEGER NOT NULL DEFAULT 0,
      budget_kind_change_id TEXT NOT NULL DEFAULT '',
      amount INTEGER CHECK (amount > 0),
      amount_at INTEGER NOT NULL DEFAULT 0,
      amount_change_id TEXT NOT NULL DEFAULT '',
      paid_by_hand INTEGER NOT NULL DEFAULT 0,
      paid_by_hand_at INTEGER NOT NULL DEFAULT 0,
      paid_by_hand_change_id TEXT NOT NULL DEFAULT '',
      CHECK (created_by IS NOT NULL OR kind = 'event'),
      CHECK ((starts_on IS NULL) = (ends_on IS NULL)),
      CHECK ((starts_at IS NULL) = (ends_at IS NULL)),
      CHECK ((kind = 'event') = ((starts_on IS NULL) != (starts_at IS NULL))),
      CHECK ((kind = 'budget') = (budget_kind IS NOT NULL)),
      CHECK ((kind = 'budget') = (amount IS NOT NULL)),
      CHECK (paid_by_hand = 0 OR budget_kind IN ('expense', 'debt', 'subscription'))
    );
    INSERT INTO items (id, kind, space_id, title, description, date, created_by, created_at, seq,
      space_at, space_change_id, title_at, title_change_id, description_at, description_change_id,
      date_at, date_change_id, repeat, repeat_from, repeat_at, repeat_change_id, parent_id,
      parent_at, parent_change_id, starts_on, ends_on, starts_at, ends_at, time_at, time_change_id,
      time, series_id, position, position_at, position_change_id)
    SELECT id, kind, space_id, title, description, date, created_by, created_at, seq,
      space_at, space_change_id, title_at, title_change_id, description_at, description_change_id,
      date_at, date_change_id, repeat, repeat_from, repeat_at, repeat_change_id, parent_id,
      parent_at, parent_change_id, starts_on, ends_on, starts_at, ends_at, time_at, time_change_id,
      time, series_id, position, position_at, position_change_id
    FROM old_items;
    DROP TABLE old_items;
    CREATE INDEX items_by_seq ON items (seq);
    CREATE INDEX items_by_space ON items (space_id);
    CREATE INDEX items_by_parent ON items (parent_id) WHERE parent_id IS NOT NULL;
    CREATE INDEX items_by_series ON items (series_id) WHERE series_id IS NOT NULL;
    ALTER TABLE list_lines ADD COLUMN budget_kind TEXT
      CHECK (budget_kind IN ('income', 'expense', 'debt', 'subscription', 'budget'));
    ALTER TABLE household ADD COLUMN currency TEXT NOT NULL DEFAULT ''`);

    const now = Date.now();
    const seq = sql
      .exec<{ seq: number }>("UPDATE household SET seq = seq + 1 RETURNING seq")
      .one().seq;
    sql.exec(
      `INSERT INTO spaces (id, kind, name, created_at, seq, name_at, colour, colour_at)
       VALUES (?, 'budget', 'Budget', ?, ?, ?, 'ochre', ?)`,
      newId(),
      now,
      seq,
      now,
      now,
    );
  },
  `CREATE TABLE debt_statements (
    id TEXT PRIMARY KEY,
    item_id TEXT NOT NULL REFERENCES items (id),
    day TEXT NOT NULL,
    balance INTEGER NOT NULL CHECK (balance >= 0),
    rate INTEGER CHECK (rate >= 0),
    set_at INTEGER NOT NULL,
    set_by TEXT NOT NULL REFERENCES members (id),
    seq INTEGER NOT NULL
  );
  CREATE INDEX debt_statements_by_seq ON debt_statements (seq);
  CREATE INDEX debt_statements_by_item ON debt_statements (item_id)`,
  `CREATE TABLE budget_drafts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    name_at INTEGER NOT NULL,
    name_change_id TEXT NOT NULL,
    made_by TEXT NOT NULL REFERENCES members (id),
    made_at INTEGER NOT NULL,
    closed_at INTEGER,
    seq INTEGER NOT NULL
  );
  CREATE INDEX budget_drafts_by_seq ON budget_drafts (seq);
  CREATE TABLE budget_draft_changes (
    id TEXT PRIMARY KEY,
    draft_id TEXT NOT NULL REFERENCES budget_drafts (id),
    target TEXT NOT NULL CHECK (target IN ('item', 'line')),
    target_id TEXT NOT NULL,
    change TEXT NOT NULL CHECK (change IN ('add', 'edit', 'remove')),
    fields TEXT NOT NULL,
    fields_set TEXT NOT NULL,
    seq INTEGER NOT NULL,
    UNIQUE (draft_id, target_id)
  );
  CREATE INDEX budget_draft_changes_by_seq ON budget_draft_changes (seq);
  CREATE TABLE budget_versions (
    id TEXT PRIMARY KEY,
    draft_id TEXT NOT NULL REFERENCES budget_drafts (id),
    draft_name TEXT NOT NULL,
    made_by TEXT NOT NULL REFERENCES members (id),
    made_at INTEGER NOT NULL,
    plan BLOB NOT NULL,
    seq INTEGER NOT NULL
  );
  CREATE INDEX budget_versions_by_seq ON budget_versions (seq)`,
  `PRAGMA defer_foreign_keys = on;
  CREATE TABLE old_stickers AS SELECT * FROM stickers;
  DROP TABLE stickers;
  CREATE TABLE stickers (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL REFERENCES pages (id),
    x REAL NOT NULL,
    y REAL NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('task', 'event', 'note', 'image')),
    item_id TEXT REFERENCES items (id),
    placed_at INTEGER NOT NULL,
    placed_change_id TEXT NOT NULL,
    placed_by TEXT NOT NULL REFERENCES members (id),
    seq INTEGER NOT NULL,
    occurrence TEXT,
    height REAL NOT NULL DEFAULT 0,
    image_id TEXT,
    caption TEXT NOT NULL DEFAULT '',
    image_width INTEGER NOT NULL DEFAULT 0,
    image_height INTEGER NOT NULL DEFAULT 0,
    CHECK ((item_id IS NULL) = (kind = 'image')),
    CHECK ((image_id IS NULL) = (kind != 'image'))
  );
  INSERT INTO stickers (id, page_id, x, y, kind, item_id, placed_at, placed_change_id, placed_by,
    seq, occurrence, height)
  SELECT id, page_id, x, y, kind, item_id, placed_at, placed_change_id, placed_by, seq,
    occurrence, height
  FROM old_stickers;
  DROP TABLE old_stickers;
  CREATE INDEX stickers_by_seq ON stickers (seq);
  CREATE INDEX stickers_by_page ON stickers (page_id, occurrence);
  CREATE INDEX stickers_by_item ON stickers (item_id);
  CREATE UNIQUE INDEX one_sticker_per_image ON stickers (image_id) WHERE image_id IS NOT NULL;
  CREATE TABLE image_files (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL,
    uploaded_by TEXT NOT NULL REFERENCES members (id),
    uploaded_at INTEGER NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    picture BLOB NOT NULL,
    thumbnail BLOB NOT NULL,
    unshown_since INTEGER
  )`,
];

/** Work on the household's data that needs today's code rather than the code of the migration
 *  that queued it, by adding its name to the household_jobs table. It runs after every migration,
 *  and must have no effect on storage that has nothing for it to do. */
export type HouseholdJob = (storage: DurableObjectStorage) => void;

/** Runs, each in its own transaction, the jobs that migrations queued, and forgets them. A job
 *  that fails is undone and stays queued, to run again next time. Queued jobs this code doesn't
 *  know are left for code that does. */
export function runJobs(
  storage: DurableObjectStorage,
  jobs: Readonly<Record<string, HouseholdJob>>,
): void {
  const { sql } = storage;
  const queued = sql.exec<{ name: string }>("SELECT name FROM household_jobs").toArray();
  for (const { name } of queued) {
    const job = jobs[name];
    if (!job) continue;
    try {
      storage.transactionSync(() => {
        job(storage);
        sql.exec("DELETE FROM household_jobs WHERE name = ?", name);
      });
    } catch (error) {
      console.error(`The household's job “${name}” failed: ${error}`);
    }
  }
}

/** Runs, in order, each migration the storage hasn't run yet, in its own transaction. A migration
 *  that fails is undone and stops the rest, with an error that names it by its number. Storage
 *  that ran newer migrations is left as it is. */
export function migrate(storage: DurableObjectStorage, migrations: readonly Migration[]): void {
  const { sql } = storage;
  sql.exec(
    "CREATE TABLE IF NOT EXISTS migrations (number INTEGER PRIMARY KEY, ran_at INTEGER NOT NULL)",
  );
  const lastRun =
    sql.exec<{ number: number | null }>("SELECT max(number) AS number FROM migrations").one()
      .number ?? 0;

  migrations.slice(lastRun).forEach((migration, index) => {
    const number = lastRun + index + 1;
    try {
      storage.transactionSync(() => {
        if (typeof migration === "string") sql.exec(migration);
        else migration(sql);
        sql.exec("INSERT INTO migrations (number, ran_at) VALUES (?, ?)", number, Date.now());
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const failed = `Storage change ${number} in apps/server/src/migrations.ts failed`;
      throw new Error(`${failed}: ${reason}`, { cause: error });
    }
  });
}

const startingLocallyAfresh =
  "If a branch's storage change ran here and merging main moved it later in that list, start the " +
  "local household afresh: stop the local backend, delete apps/server/.wrangler/state, which " +
  "loses everything stored locally, and start it again.";

/** Runs the household's migrations, as `migrate` does. On a local backend, the error for one that
 *  fails also says how to start the local household afresh. */
export function migrateHousehold(storage: DurableObjectStorage): void {
  try {
    migrate(storage, householdMigrations);
  } catch (error) {
    if (!isLocalBackend() || !(error instanceof Error)) throw error;
    throw new Error(`${error.message}\n${startingLocallyAfresh}`, { cause: error.cause });
  }
}
