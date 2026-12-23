import type { WhenValue } from "@foyer/shared/documents";
import type { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type { BudgetDraftChangeKind } from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import type { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import type { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import type { SetAt } from "../documents/act";

/** The rows of the new store that a conversion makes, as its tables hold them, but for the number
 *  each takes when it's written. */
export type NewRows = {
  currency: string;
  members: { id: string; name: string; colour: string }[];
  items: NewItem[];
  spaces: NewSpace[];
  positions: { member_id: string; space_id: string; position: string }[];
  lines: NewLine[];
  ticks: NewTick[];
  lastTicks: { item_id: string; occurrence: string; at: number; change_id: string }[];
  occurrences: NewOccurrence[];
  budgetItems: { item_id: string; kind: BudgetKind; amount: number }[];
  statements: NewStatement[];
  drafts: {
    id: string;
    name: string;
    made_by: string;
    made_at: number;
    closed_at: number | null;
  }[];
  draftChanges: NewDraftChange[];
  versions: {
    id: string;
    draft_id: string;
    draft_name: string;
    made_by: string;
    made_at: number;
    plan: ArrayBuffer;
  }[];
  drawings: NewDrawing[];
};

export type NewItem = {
  id: string;
  parent_id: string | null;
  space_id: string;
  position: string;
  title: string;
  google_description: string;
  task: number;
  starts: string;
  ends: string;
  time_zone: string;
  repeat: string;
  repeat_from: RepeatFrom;
  series_id: string;
  occurrence: string;
  created_by: string;
  created_at: number;
  set_at: SetAt;
};

export type NewSpace = {
  item_id: string;
  kind: SpaceKind;
  owner_id: string | null;
  shared: number;
  colour: string;
  archived: number;
  show_done: number;
};

export type NewLine = {
  id: string;
  parent_id: string;
  space_id: string;
  position: string;
  kind: LineKind;
  text: string;
  picture_id: string | null;
  width: number | null;
  height: number | null;
  budget_kind: BudgetKind;
  created_by: string;
  created_at: number;
};

export type NewTick = {
  id: string;
  item_id: string;
  occurrence: string;
  done_by: string;
  done_at: number;
  change_id: string;
};

export type NewOccurrence = {
  item_id: string;
  occurrence: string;
  starts: string;
  ends: string;
  time_zone: string;
  skipped: number;
};

export type NewStatement = {
  id: string;
  item_id: string;
  on_day: string;
  balance: number;
  rate: number | null;
  set_by: string;
  set_at: number;
};

export type NewDraftChange = {
  id: string;
  draft_id: string;
  target_id: string;
  target: "item" | "line";
  change: BudgetDraftChangeKind;
  fields: ArrayBuffer;
};

/** A drawing, with the page of today's its strokes are on. */
export type NewDrawing = {
  id: string;
  page_id: string;
  item_id: string | null;
  space_id: string;
  width: number;
  height: number;
  guides: string;
  date: string;
  under: string;
};

/** When something is, as an item's or an occurrence's columns hold it. */
export function columnsOf(when: WhenValue | null) {
  return {
    starts: when?.starts ?? "",
    ends: when?.ends ?? "",
    time_zone: when?.timeZone ?? "",
  };
}

/** Bytes as a column holds them. */
export function bufferOf(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer as ArrayBuffer;
}
