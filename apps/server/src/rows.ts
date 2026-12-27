import { create, fromBinary } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import type { SomePaint } from "@foyer/shared";
import {
  type BudgetKind,
  DebtStatementSchema,
} from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import {
  type BudgetDraftChangeKind,
  BudgetDraftChangeSchema,
  BudgetDraftItemSchema,
  BudgetDraftLineSchema,
  BudgetDraftSchema,
  BudgetPlanSchema,
  BudgetVersionSchema,
} from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import {
  GoogleConnectionSchema,
  GoogleConnectionState,
  OtherCalendarSchema,
  OtherEventSchema,
} from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import {
  HouseholdSchema,
  MemberSchema,
  PaintSchema,
} from "@foyer/shared/gen/foyer/documents/v1/household_pb";
import {
  ItemSchema,
  OccurrenceSchema,
  type RepeatFrom,
  TickSchema,
} from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { type LineKind, LineSchema } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import {
  GoneSchema,
  type PullReply,
  PullReplySchema,
  type Row,
  RowKind,
  RowSchema,
} from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { type SpaceKind, SpacePositionSchema } from "@foyer/shared/gen/foyer/documents/v1/space_pb";

/** The most rows one pull gives, unless one change alone touched more. */
export const pullLimit = 500;

/** The number of the household's last change. */
export function latestSeq(sql: SqlStorage): number {
  return sql.exec<{ latest: number }>("SELECT last_seq AS latest FROM household").one().latest;
}

/** The rows a member sees that changed after a cursor, in the order they changed, never splitting
 *  those of one change between two pulls. With a space, only what's in it, without what's deleted,
 *  and nothing when the member can't see it. */
export function pullRows(
  sql: SqlStorage,
  memberId: string,
  { cursor, spaceId = "" }: { cursor: number; spaceId?: string },
): PullReply {
  const asked = spaceId === "" ? sources : sources.filter(({ inSpace }) => inSpace !== null);
  const bindings = [memberId, spaceId, cursor];
  const seqs = asked
    .flatMap((source) =>
      sql
        .exec<{ seq: number }>(
          `SELECT ${source.table}.seq AS seq FROM ${matching(source, spaceId)} ORDER BY 1 LIMIT ?4`,
          ...bindings,
          pullLimit + 1,
        )
        .toArray(),
    )
    .map(({ seq }) => seq)
    .sort((a, b) => a - b);
  const [earliest] = seqs;
  const beyond = seqs[pullLimit];
  const latest = latestSeq(sql);
  const fits = earliest === undefined || beyond === undefined;
  const upTo = fits ? latest : beyond > earliest ? beyond - 1 : beyond;

  const rows = asked.flatMap((source) =>
    sql
      .exec<Stored>(
        `SELECT ${source.table}.seq AS seq, ${source.columns} FROM ${matching(source, spaceId)}
           AND ${source.table}.seq <= ?4`,
        ...bindings,
        upTo,
      )
      .toArray()
      .map((stored) =>
        create(RowSchema, { seq: BigInt(Number(stored.seq)), row: source.toRow(stored) }),
      ),
  );
  rows.sort((a, b) => Number(a.seq - b.seq));
  return create(PullReplySchema, { rows, cursor: BigInt(upTo), done: upTo === latest });
}

/** Everything live in a space, whoever sees it. */
export function rowsInSpace(sql: SqlStorage, spaceId: string): Row["row"][] {
  return sources
    .filter(({ inSpace }) => inSpace !== null)
    .flatMap((source) =>
      sql
        .exec<Stored>(
          `SELECT ${source.columns} FROM ${source.from}
           WHERE ${source.inSpace} = ? AND ${source.live} ORDER BY ${source.key}`,
          spaceId,
        )
        .toArray()
        .map(source.toRow),
    );
}

/** The rows of a kind that a member sees and `where` holds for, whose own values start at `?2`. */
export function rowsSeenBy<Kind extends RowKindSent>(
  sql: SqlStorage,
  memberId: string,
  kind: Kind,
  where = always,
  ...values: SqlStorageValue[]
): RowSent<Kind>[] {
  const { from, seen, live } = sourceOf(kind);
  const matches = `${from} WHERE ${seen} AND ${live} AND (${where})`;
  return readRows(sql, kind, matches, memberId, ...values);
}

/** The rows of a kind that belong to an item, whoever sees it. */
export function rowsOfItem<Kind extends "tick" | "occurrence" | "debtStatement">(
  sql: SqlStorage,
  itemId: string,
  kind: Kind,
): RowSent<Kind>[] {
  const { table } = sourceOf(kind);
  return readRows(sql, kind, `${table} WHERE ${table}.item_id = ?`, itemId);
}

/** The kinds of rows a device receives, but for word that something is gone. */
export type RowKindSent = Exclude<Row["row"]["case"], "gone" | undefined>;

/** A row of a kind, as a device receives it. */
export type RowSent<Kind extends RowKindSent> = Extract<Row["row"], { case: Kind }>["value"];

function readRows<Kind extends RowKindSent>(
  sql: SqlStorage,
  kind: Kind,
  from: string,
  ...values: SqlStorageValue[]
): RowSent<Kind>[] {
  const { columns, toRow } = sourceOf(kind);
  return sql
    .exec<Stored>(`SELECT ${columns} FROM ${from}`, ...values)
    .toArray()
    .map((stored) => toRow(stored).value as RowSent<Kind>);
}

function sourceOf(kind: RowKindSent): Source {
  return sources.find(({ table }) => table === tables[kind]) as Source;
}

type Stored = Record<string, SqlStorageValue>;

type Source = {
  table: string;
  from: string;
  columns: string;
  key: string;
  seen: string;
  inSpace: string | null;
  live: string;
  toRow: (stored: Stored) => Row["row"];
};

function matching({ table, from, seen, inSpace, live }: Source, spaceId: string): string {
  const within = spaceId === "" ? "?2 = ''" : `${inSpace} = ?2 AND ${live}`;
  return `${from} WHERE ${table}.seq > ?3 AND ${seen} AND ${within}`;
}

const seenHome = "(home.shared = 1 OR home.owner_id = ?1)";

const everyone = "?1 != ''";

const always = "true";

const tables: Record<RowKindSent, string> = {
  household: "household",
  member: "members",
  item: "items",
  line: "lines",
  tick: "ticks",
  occurrence: "occurrences",
  spacePosition: "space_positions",
  debtStatement: "debt_statements",
  budgetDraft: "budget_drafts",
  budgetDraftChange: "budget_draft_changes",
  budgetVersion: "budget_versions",
  googleConnection: "google_connections",
  otherCalendar: "other_calendars",
  otherEvent: "other_events",
};

const sources: readonly Source[] = [
  source<{ currency: string; paint: string; google_calendar: number }>({
    table: "household",
    columns: "currency, paint, google_calendar",
    toRow: ({ currency, paint, google_calendar }) => ({
      case: "household",
      value: create(HouseholdSchema, {
        currency,
        paint: create(PaintSchema, JSON.parse(paint) as SomePaint),
        googleCalendar: google_calendar !== 0,
      }),
    }),
  }),
  source<{ id: string; name: string; colour: string }>({
    table: "members",
    columns: "id, name, colour",
    toRow: (member) => ({ case: "member", value: create(MemberSchema, member) }),
  }),
  source<{
    id: string;
    parent_id: string | null;
    space_id: string;
    position: string;
    title: string;
    task: number;
    starts: string;
    ends: string;
    time_zone: string;
    repeat: string;
    repeat_from: RepeatFrom;
    series_id: string;
    occurrence: string;
    icon: string;
    google_description: string;
    created_by: string;
    created_at: number;
    deleted_by: string | null;
    space_kind: SpaceKind | null;
    owner_id: string | null;
    shared: number;
    shared_seq: number;
    colour: string;
    archived: number;
    show_done: number;
    budget_kind: BudgetKind | null;
    amount: number;
    habit_colour: string | null;
    ended_at: number | null;
    puzzle_of: string | null;
    explained: string;
  }>({
    table: "items",
    from: `items JOIN spaces AS home ON home.item_id = items.space_id
      LEFT JOIN spaces AS own ON own.item_id = items.id
      LEFT JOIN budget_items ON budget_items.item_id = items.id
      LEFT JOIN habits ON habits.item_id = items.id`,
    columns: `items.id, items.parent_id, items.space_id, items.position, items.title, items.task,
      items.starts, items.ends, items.time_zone, items.repeat, items.repeat_from, items.series_id,
      items.occurrence, items.icon, items.google_description, items.created_by, items.created_at,
      items.deleted_by,
      own.kind AS space_kind, own.owner_id, own.shared, own.shared_seq, own.colour, own.archived,
      own.show_done, budget_items.kind AS budget_kind, budget_items.amount,
      habits.colour AS habit_colour, habits.ended_at, habits.puzzle_of, habits.explained`,
    seen: seenHome,
    inSpace: "items.space_id",
    live: "items.deleted_at IS NULL",
    toRow: (item) =>
      item.deleted_by !== null
        ? gone(RowKind.ITEM, item.id, item.deleted_by)
        : {
            case: "item",
            value: create(ItemSchema, {
              id: item.id,
              parentId: item.parent_id ?? "",
              spaceId: item.space_id,
              position: item.position,
              title: item.title,
              task: item.task !== 0,
              ...(item.starts === ""
                ? {}
                : { when: { starts: item.starts, ends: item.ends, timeZone: item.time_zone } }),
              repeat: item.repeat,
              repeatFrom: item.repeat_from,
              seriesId: item.series_id,
              occurrence: item.occurrence,
              icon: item.icon,
              googleDescription: item.google_description,
              createdBy: item.created_by,
              ...(item.created_by === "" ? {} : { createdAt: timestampFromMs(item.created_at) }),
              ...(item.space_kind === null
                ? {}
                : {
                    space: {
                      kind: item.space_kind,
                      ownerId: item.owner_id ?? "",
                      shared: item.shared !== 0,
                      sharedSeq: BigInt(item.shared_seq),
                      colour: item.colour,
                      archived: item.archived !== 0,
                      showDone: item.show_done !== 0,
                    },
                  }),
              ...(item.budget_kind === null
                ? {}
                : { budget: { kind: item.budget_kind, amount: BigInt(item.amount) } }),
              ...(item.habit_colour === null
                ? {}
                : {
                    habit: {
                      colour: item.habit_colour,
                      ...(item.ended_at === null
                        ? {}
                        : { endedAt: timestampFromMs(item.ended_at) }),
                      ...(item.puzzle_of === null
                        ? {}
                        : { puzzle: { explained: JSON.parse(item.explained) as string[] } }),
                    },
                  }),
            }),
          },
  }),
  source<{
    id: string;
    parent_id: string;
    space_id: string;
    position: string;
    kind: LineKind;
    text: string;
    picture_id: string | null;
    width: number;
    height: number;
    words: string | null;
    budget_kind: BudgetKind;
    created_by: string;
    created_at: number;
    deleted_by: string | null;
  }>({
    table: "lines",
    from: "lines JOIN spaces AS home ON home.item_id = lines.space_id",
    columns: `lines.id, lines.parent_id, lines.space_id, lines.position, lines.kind, lines.text,
      lines.picture_id, lines.width, lines.height, lines.words, lines.budget_kind,
      lines.created_by, lines.created_at, lines.deleted_by`,
    seen: seenHome,
    inSpace: "lines.space_id",
    live: "lines.deleted_at IS NULL",
    toRow: (line) =>
      line.deleted_by !== null
        ? gone(RowKind.LINE, line.id, line.deleted_by)
        : {
            case: "line",
            value: create(LineSchema, {
              id: line.id,
              parentId: line.parent_id,
              spaceId: line.space_id,
              position: line.position,
              kind: line.kind,
              text: line.text,
              ...(line.picture_id === null
                ? {}
                : {
                    picture: {
                      pictureId: line.picture_id,
                      width: line.width,
                      height: line.height,
                    },
                  }),
              budgetKind: line.budget_kind,
              createdBy: line.created_by,
              createdAt: timestampFromMs(line.created_at),
              words: line.words ?? "",
            }),
          },
  }),
  source<{
    id: string;
    item_id: string;
    occurrence: string;
    done_by: string;
    done_at: number;
    squares: string | null;
    slides: number;
  }>({
    table: "ticks",
    from: `ticks JOIN items ON items.id = ticks.item_id
      JOIN spaces AS home ON home.item_id = items.space_id`,
    columns: `ticks.id, ticks.item_id, ticks.occurrence, ticks.done_by, ticks.done_at,
      ticks.squares, ticks.slides`,
    seen: `${seenHome} AND items.deleted_at IS NULL`,
    inSpace: "items.space_id",
    live: "items.deleted_at IS NULL",
    toRow: (tick) => ({
      case: "tick",
      value: create(TickSchema, {
        id: tick.id,
        itemId: tick.item_id,
        occurrence: tick.occurrence,
        doneBy: tick.done_by,
        doneAt: timestampFromMs(tick.done_at),
        ...(tick.squares === null
          ? {}
          : { solved: { squares: tick.squares, slides: tick.slides } }),
      }),
    }),
  }),
  source<{
    item_id: string;
    occurrence: string;
    starts: string;
    ends: string;
    time_zone: string;
    skipped: number;
  }>({
    table: "occurrences",
    from: `occurrences JOIN items ON items.id = occurrences.item_id
      JOIN spaces AS home ON home.item_id = items.space_id`,
    columns: `occurrences.item_id, occurrences.occurrence, occurrences.starts, occurrences.ends,
      occurrences.time_zone, occurrences.skipped`,
    key: "occurrences.item_id, occurrences.occurrence",
    seen: `${seenHome} AND items.deleted_at IS NULL`,
    inSpace: "items.space_id",
    live: "items.deleted_at IS NULL",
    toRow: ({ item_id, occurrence, starts, ends, time_zone, skipped }) => ({
      case: "occurrence",
      value: create(OccurrenceSchema, {
        itemId: item_id,
        occurrence,
        ...(starts === "" ? {} : { when: { starts, ends, timeZone: time_zone } }),
        skipped: skipped !== 0,
      }),
    }),
  }),
  source<{ space_id: string; position: string }>({
    table: "space_positions",
    columns: "space_id, position",
    seen: "space_positions.member_id = ?1",
    toRow: ({ space_id, position }) => ({
      case: "spacePosition",
      value: create(SpacePositionSchema, { spaceId: space_id, position }),
    }),
  }),
  source<{
    id: string;
    item_id: string;
    on_day: string;
    balance: number;
    rate: number | null;
    set_by: string;
    set_at: number;
  }>({
    table: "debt_statements",
    from: `debt_statements JOIN items ON items.id = debt_statements.item_id
      JOIN spaces AS home ON home.item_id = items.space_id`,
    columns: `debt_statements.id, debt_statements.item_id, debt_statements.on_day,
      debt_statements.balance, debt_statements.rate, debt_statements.set_by,
      debt_statements.set_at`,
    seen: `${seenHome} AND items.deleted_at IS NULL`,
    inSpace: "items.space_id",
    live: "items.deleted_at IS NULL",
    toRow: (statement) => ({
      case: "debtStatement",
      value: create(DebtStatementSchema, {
        id: statement.id,
        itemId: statement.item_id,
        on: statement.on_day,
        balance: BigInt(statement.balance),
        ...(statement.rate === null ? {} : { rate: statement.rate }),
        setBy: statement.set_by,
        setAt: timestampFromMs(statement.set_at),
      }),
    }),
  }),
  source<{ id: string; name: string; made_by: string; made_at: number; closed_at: number | null }>({
    table: "budget_drafts",
    columns: "id, name, made_by, made_at, closed_at",
    toRow: (draft) => ({
      case: "budgetDraft",
      value: create(BudgetDraftSchema, {
        id: draft.id,
        name: draft.name,
        madeBy: draft.made_by,
        madeAt: timestampFromMs(draft.made_at),
        ...(draft.closed_at === null ? {} : { closedAt: timestampFromMs(draft.closed_at) }),
      }),
    }),
  }),
  source<{
    id: string;
    draft_id: string;
    target_id: string;
    target: "item" | "line";
    change: BudgetDraftChangeKind;
    fields: ArrayBuffer;
  }>({
    table: "budget_draft_changes",
    columns: "id, draft_id, target_id, target, change, fields",
    toRow: (stored) => {
      const fields = new Uint8Array(stored.fields);
      return {
        case: "budgetDraftChange",
        value: create(BudgetDraftChangeSchema, {
          id: stored.id,
          draftId: stored.draft_id,
          targetId: stored.target_id,
          change: stored.change,
          target:
            stored.target === "item"
              ? { case: "item", value: fromBinary(BudgetDraftItemSchema, fields) }
              : { case: "line", value: fromBinary(BudgetDraftLineSchema, fields) },
        }),
      };
    },
  }),
  source<{
    id: string;
    draft_id: string;
    draft_name: string;
    made_by: string;
    made_at: number;
    plan: ArrayBuffer;
  }>({
    table: "budget_versions",
    columns: "id, draft_id, draft_name, made_by, made_at, plan",
    toRow: (version) => ({
      case: "budgetVersion",
      value: create(BudgetVersionSchema, {
        id: version.id,
        draftId: version.draft_id,
        draftName: version.draft_name,
        madeBy: version.made_by,
        madeAt: timestampFromMs(version.made_at),
        plan: fromBinary(BudgetPlanSchema, new Uint8Array(version.plan)),
      }),
    }),
  }),
  source<StoredConnection>({
    table: "google_connections",
    columns: "member_id, state, calendar_id, read_at, others_in_month",
    key: "google_connections.member_id",
    seen: "google_connections.member_id = ?1",
    toRow: (connection) => ({
      case: "googleConnection",
      value: create(GoogleConnectionSchema, {
        memberId: connection.member_id,
        state: stateSentOf(connection),
        othersInMonth: connection.others_in_month !== 0,
      }),
    }),
  }),
  source<{ id: string; name: string }>({
    table: "other_calendars",
    columns: "id, name",
    seen: "other_calendars.member_id = ?1",
    toRow: (calendar) => ({
      case: "otherCalendar",
      value: create(OtherCalendarSchema, calendar),
    }),
  }),
  source<{
    id: string;
    calendar_id: string;
    title: string;
    starts: string;
    ends: string;
    time_zone: string;
  }>({
    table: "other_events",
    from: "other_events CROSS JOIN other_calendars ON other_calendars.id = other_events.calendar_id",
    columns: `other_events.id, other_events.calendar_id, other_events.title, other_events.starts,
      other_events.ends, other_events.time_zone`,
    seen: "other_calendars.member_id = ?1",
    toRow: ({ id, calendar_id, title, starts, ends, time_zone }) => ({
      case: "otherEvent",
      value: create(OtherEventSchema, {
        id,
        calendarId: calendar_id,
        title,
        when: { starts, ends, timeZone: time_zone },
      }),
    }),
  }),
  source<{ kind: RowKind; id: string }>({
    table: "gone",
    columns: "kind, id",
    seen: "(gone.member_id IS NULL OR (gone.member_id = ?1) != gone.all_but)",
    toRow: ({ kind, id }) => gone(kind, id, ""),
  }),
];

type StoredConnection = {
  member_id: string;
  state: GoogleConnectionState;
  calendar_id: string | null;
  read_at: number | null;
  others_in_month: number;
};

function stateSentOf({ state, calendar_id, read_at }: StoredConnection): GoogleConnectionState {
  const { CONNECTED, CALENDAR_REFUSED } = GoogleConnectionState;
  const wasRefused = calendar_id === null && read_at !== null;
  return state === CONNECTED && wasRefused ? CALENDAR_REFUSED : state;
}

function source<Values extends Stored>(
  values: { table: string; columns: string; toRow: (stored: Values) => Row["row"] } & Partial<
    Omit<Source, "toRow">
  >,
): Source {
  const { table, toRow } = values;
  const key = `${table}.id`;
  const defaults = { from: table, key, seen: everyone, inSpace: null, live: always };
  return { ...defaults, ...values, toRow: (stored) => toRow(stored as Values) };
}

function gone(kind: RowKind, id: string, deletedBy: string): Row["row"] {
  return { case: "gone", value: create(GoneSchema, { kind, id, deletedBy }) };
}
