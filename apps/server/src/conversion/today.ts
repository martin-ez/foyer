import type { BudgetKindName } from "@foyer/shared";

/** Everything today's store holds that the conversion reads, but for ink and pictures' files, which
 *  it reads a few at a time: each table's rows as they're stored, in a fixed order. */
export type TodaysHousehold = {
  /** The number of its last change. */
  seq: number;
  currency: string;
  members: TodaysMember[];
  spaces: TodaysSpace[];
  items: TodaysItem[];
  lines: TodaysLine[];
  pages: TodaysPage[];
  stickers: TodaysSticker[];
  groups: TodaysTextGroup[];
  blocks: TodaysTextBlock[];
  images: TodaysImage[];
  completions: TodaysCompletion[];
  lastTicks: TodaysLastTick[];
  statements: TodaysStatement[];
  drafts: TodaysDraft[];
  draftChanges: TodaysDraftChange[];
  versions: TodaysVersion[];
  /** Each space's time zone, from its Google calendar. */
  calendars: { space_id: string; google_calendar_id: string; time_zone: string }[];
  /** The Google event each event is, with the description Google has of it, if known. */
  googleEvents: { item_id: string; google_event_id: string; description: string | null }[];
  series: TodaysSeries[];
  /** The calendars outside Foyer that members chose to see. */
  otherCalendars: { id: string; member_id: string; name: string }[];
};

export type TodaysMember = { id: string; name: string };

export type TodaysSpace = {
  id: string;
  kind: "inbox" | "personal" | "shared" | "budget";
  owner_id: string | null;
  name: string | null;
  created_by: string | null;
  created_at: number;
  archived: number;
  colour: string;
  show_done: number;
};

export type TodaysItem = {
  id: string;
  kind: "task" | "event" | "note" | "budget";
  space_id: string;
  parent_id: string | null;
  position: string;
  title: string;
  description: string;
  /** 1 when someone wrote the description in Foyer, and 0 when it came from Google. */
  described_here: number;
  date: string | null;
  date_at: number;
  date_change_id: string;
  time: string | null;
  repeat: string | null;
  repeat_from: "schedule" | "completion" | null;
  repeat_at: number;
  repeat_change_id: string;
  starts_on: string | null;
  ends_on: string | null;
  starts_at: number | null;
  ends_at: number | null;
  series_id: string | null;
  budget_kind: BudgetKindName | null;
  amount: number | null;
  paid_by_hand: number;
  created_by: string | null;
  created_at: number;
};

export type TodaysLine = {
  id: string;
  space_id: string;
  parent_id: string | null;
  position: string;
  markdown: string;
  budget_kind: BudgetKindName | null;
  created_by: string;
  created_at: number;
};

export type TodaysPage = {
  id: string;
  kind: "month" | "week" | "day" | "item";
  item_id: string | null;
  width: number;
  height: number;
  guides: string;
  created_by: string;
  created_at: number;
  /** How many strokes it has that aren't erased. */
  strokes: number;
};

export type TodaysSticker = {
  id: string;
  page_id: string;
  x: number;
  y: number;
  height: number;
  kind: "task" | "event" | "note" | "image";
  item_id: string | null;
  image_id: string | null;
  caption: string;
  image_width: number;
  image_height: number;
  placed_by: string;
  placed_at: number;
};

export type TodaysTextGroup = { id: string; page_id: string; x: number; y: number; width: number };

export type TodaysTextBlock = {
  id: string;
  group_id: string;
  block_order: string;
  markdown: string;
  created_by: string;
  created_at: number;
};

export type TodaysImage = { id: string; page_id: string; width: number; height: number };

export type TodaysCompletion = {
  id: string;
  item_id: string;
  occurrence: string;
  done_by: string;
  done_at: number;
  tick_change_id: string | null;
};

export type TodaysLastTick = { item_id: string; occurrence: string; at: number; change_id: string };

export type TodaysStatement = {
  id: string;
  item_id: string;
  day: string;
  balance: number;
  rate: number | null;
  set_by: string;
  set_at: number;
};

export type TodaysDraft = {
  id: string;
  name: string;
  made_by: string;
  made_at: number;
  closed_at: number | null;
};

export type TodaysDraftChange = {
  id: string;
  draft_id: string;
  target: "item" | "line";
  target_id: string;
  change: "add" | "edit" | "remove";
  fields: string;
};

export type TodaysVersion = {
  id: string;
  draft_id: string;
  draft_name: string;
  made_by: string;
  made_at: number;
  plan: ArrayBuffer;
};

export type TodaysSeries = {
  google_calendar_id: string;
  google_event_id: string;
  series_id: string;
  made_until: number | null;
};

/** A stroke as today's store keeps it. */
export type TodaysStroke = {
  id: string;
  drawn_at: number;
  drawn_by: string;
  input: "pencil" | "finger" | "mouse" | "stylus";
  tool: "pen" | "monoline";
  colour: number;
  size: number;
  samples: ArrayBuffer;
};

/** A picture's files as today's store keeps them, with who uploaded them and when. */
export type TodaysPicture = {
  uploaded_by: string;
  uploaded_at: number;
  picture: ArrayBuffer;
  thumbnail: ArrayBuffer;
};

/** Reads everything today's store holds that the conversion needs, as it is at one moment. */
export function readToday(sql: SqlStorage): TodaysHousehold {
  const rows = <Row extends Record<string, SqlStorageValue>>(query: string): Row[] =>
    sql.exec<Row>(query).toArray();
  const [household] = rows<{ seq: number; currency: string }>(
    "SELECT seq, currency FROM household",
  );
  return {
    seq: household?.seq ?? 0,
    currency: household?.currency ?? "",
    members: rows("SELECT id, name FROM members ORDER BY joined_at, id"),
    spaces: rows(
      `SELECT id, kind, owner_id, name, created_by, created_at, archived, colour, show_done
       FROM spaces ORDER BY id`,
    ),
    items: rows(
      `SELECT id, kind, space_id, parent_id, position, title, description,
         description_change_id IN (SELECT id FROM changes)
           OR (created_by IS NOT NULL AND description_at = created_at) AS described_here,
         date, date_at, date_change_id, time, repeat, repeat_from, repeat_at, repeat_change_id,
         starts_on, ends_on, starts_at, ends_at, series_id, budget_kind, amount, paid_by_hand,
         created_by, created_at
       FROM items ORDER BY id`,
    ),
    lines: rows(
      `SELECT id, space_id, parent_id, position, markdown, budget_kind, created_by, created_at
       FROM list_lines ORDER BY id`,
    ),
    pages: rows(
      `SELECT id, kind, item_id, width, height, guides, created_by, created_at,
         (SELECT count(*) FROM strokes
          WHERE page_id = pages.id AND samples IS NOT NULL) AS strokes
       FROM pages ORDER BY created_at, id`,
    ),
    stickers: rows(
      `SELECT id, page_id, x, y, height, kind, item_id, image_id, caption, image_width,
         image_height, placed_by, placed_at
       FROM stickers ORDER BY id`,
    ),
    groups: rows("SELECT id, page_id, x, y, width FROM text_groups ORDER BY id"),
    blocks: rows(
      `SELECT id, group_id, block_order, markdown, created_by, created_at
       FROM text_blocks ORDER BY id`,
    ),
    images: rows("SELECT id, page_id, width, height FROM image_files ORDER BY id"),
    completions: rows(
      `SELECT id, item_id, occurrence, done_by, done_at, tick_change_id
       FROM completions ORDER BY id`,
    ),
    lastTicks: rows(
      "SELECT item_id, occurrence, at, change_id FROM last_ticks ORDER BY item_id, occurrence",
    ),
    statements: rows(
      `SELECT id, item_id, day, balance, rate, set_by, set_at FROM debt_statements ORDER BY id`,
    ),
    drafts: rows("SELECT id, name, made_by, made_at, closed_at FROM budget_drafts ORDER BY id"),
    draftChanges: rows(
      `SELECT id, draft_id, target, target_id, change, fields
       FROM budget_draft_changes ORDER BY id`,
    ),
    versions: rows(
      `SELECT id, draft_id, draft_name, made_by, made_at, plan FROM budget_versions ORDER BY id`,
    ),
    calendars: rows(
      "SELECT space_id, google_calendar_id, time_zone FROM space_calendars ORDER BY space_id",
    ),
    googleEvents: rows(
      `SELECT item_id, google_event_id, fields ->> 'description' AS description
       FROM google_events ORDER BY item_id`,
    ),
    series: rows(
      `SELECT google_calendar_id, google_event_id, series_id, made_until
       FROM google_series ORDER BY series_id`,
    ),
    otherCalendars: rows("SELECT id, member_id, name FROM other_calendars ORDER BY id"),
  };
}

/** The strokes on one of today's pages that aren't erased. */
export function readStrokes(sql: SqlStorage, pageId: string): TodaysStroke[] {
  return sql
    .exec<TodaysStroke>(
      `SELECT id, drawn_at, drawn_by, input, tool, colour, size, samples FROM strokes
       WHERE page_id = ? AND samples IS NOT NULL ORDER BY id`,
      pageId,
    )
    .toArray();
}

/** The files of one of today's pictures, or null when they never arrived. */
export function readPicture(sql: SqlStorage, imageId: string): TodaysPicture | null {
  const [picture] = sql
    .exec<TodaysPicture>(
      "SELECT uploaded_by, uploaded_at, picture, thumbnail FROM image_files WHERE id = ?",
      imageId,
    )
    .toArray();
  return picture ?? null;
}

/** Whether a member sees what's in a space of today's: everyone, or only its owner. */
export function seesToday(
  memberId: string,
  space: Pick<TodaysSpace, "owner_id"> | undefined,
): boolean {
  return space !== undefined && (space.owner_id === null || space.owner_id === memberId);
}
