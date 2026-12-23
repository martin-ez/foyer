import { amountWords, plainText } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import type { SetAt } from "../documents/act";
import type { Switched } from "../documents/sign-ins";

/** Something written in the new app since the switch: what was done, its words, the names of what
 *  it's in, from its space down, and what else says which thing it is. */
export type Written = {
  what: "added" | "changed" | "ticked" | "unticked" | "deleted";
  words: string;
  place: string[];
  detail: string;
  by: string;
  pictureId: string | null;
  at: number;
};

/** What was written since the household last switched, and when it switched and went back. */
export type WrittenSince = Switched & { written: Written[] };

const namesOfValues: Record<string, string> = {
  title: "its name",
  text: "its words",
  when: "its date",
  repeat: "how it repeats",
  task: "whether it's a task",
  icon: "its icon",
  place: "where it is",
  kind: "its kind",
  amount: "its amount",
  googleDescription: "its description in Google",
  shared: "who sees it",
  colour: "its colour",
  archived: "whether it's archived",
  show_done: "whether done tasks show",
};

type Thing = {
  id: string;
  parent_id: string | null;
  words: string;
  is_picture: number;
  picture_id: string | null;
  date: string;
  by: string | null;
  created_at: number;
  deletion_id: string | null;
  deleted_at: number | null;
  deleted_by: string | null;
  set_at: string;
};

/** Everything a member can see that was written since the household switched, in the order it was
 *  written: what's new, changed, ticked, unticked or deleted. Devices' changes are found by their
 *  numbers, so a device's clock can't hide any, and those from Google by when they were read. */
export function writtenSince(
  sql: SqlStorage,
  memberId: string,
  { at, seq }: Pick<Switched, "at" | "seq">,
): Written[] {
  const seen = "(spaces.shared = 1 OR spaces.owner_id = ?1)";
  const items = new Map(
    sql
      .exec<{ id: string; parent_id: string | null; title: string; kind: SpaceKind | null }>(
        `SELECT items.id, items.parent_id, items.title, own.kind
         FROM items JOIN spaces ON spaces.item_id = items.space_id
           LEFT JOIN spaces AS own ON own.item_id = items.id
         WHERE ${seen}`,
        memberId,
      )
      .toArray()
      .map((item) => [item.id, item]),
  );
  const changes = new Set(
    sql
      .exec<{ id: string }>("SELECT id FROM changes WHERE seq > ? AND refused IS NULL", seq)
      .toArray()
      .map(({ id }) => id),
  );
  const isSince = (changeId: string, madeAt: number | null) =>
    changes.has(changeId) || (madeAt ?? 0) >= at;

  const nameOf = (id: string): string => {
    const item = items.get(id);
    if (item?.kind === SpaceKind.INBOX) return "Inbox";
    if (item?.kind === SpaceKind.BUDGET) return "Budget";
    return item?.title || "Untitled";
  };
  const inside = (id: string | null): string[] => {
    const parents: string[] = [];
    for (let at = id; at !== null && items.has(at); at = items.get(at)?.parent_id ?? null) {
      parents.unshift(at);
    }
    return parents;
  };
  const placeOf = (id: string | null): string[] => inside(id).map(nameOf);

  const touched = sql
    .exec<Thing>(
      `SELECT items.id, items.parent_id, items.title AS words, 0 AS is_picture, NULL AS picture_id,
         items.starts AS date, makers.name AS by, items.created_at, items.deletion_id,
         items.deleted_at, removers.name AS deleted_by, items.set_at
       FROM items JOIN spaces ON spaces.item_id = items.space_id
         LEFT JOIN members AS makers ON makers.id = items.created_by
         LEFT JOIN members AS removers ON removers.id = items.deleted_by
       WHERE items.seq > ?2 AND ${seen}
       UNION ALL
       SELECT lines.id, lines.parent_id, lines.text, lines.kind = ?3, lines.picture_id, '',
         makers.name, lines.created_at, lines.deletion_id, lines.deleted_at, removers.name,
         lines.set_at
       FROM lines JOIN spaces ON spaces.item_id = lines.space_id
         LEFT JOIN members AS makers ON makers.id = lines.created_by
         LEFT JOIN members AS removers ON removers.id = lines.deleted_by
       WHERE lines.seq > ?2 AND ${seen}`,
      memberId,
      seq,
      LineKind.PICTURE,
    )
    .toArray()
    .map((thing) => ({
      ...thing,
      setSince: Object.entries(JSON.parse(thing.set_at) as SetAt).filter(([, [setAt, id]]) =>
        isSince(id, setAt),
      ),
    }));
  const moved = new Set(
    touched.flatMap(({ id, setSince }) =>
      setSince.some(([value]) => value === "place") ? [id] : [],
    ),
  );
  const deletionOf = new Map(touched.map(({ id, deletion_id }) => [id, deletion_id]));

  const things = touched.flatMap((thing): Written[] => {
    const { setSince, created_at, deletion_id, parent_id } = thing;
    const about = {
      words: items.has(thing.id) ? nameOf(thing.id) : wordsOf(thing),
      place: placeOf(parent_id),
      pictureId: thing.picture_id,
      detail: thing.date.replace("T", " "),
    };
    if (deletion_id !== null) {
      const wentWithParent = parent_id !== null && deletionOf.get(parent_id) === deletion_id;
      const { deleted_at, deleted_by } = thing;
      if (created_at >= at || !isSince(deletion_id, deleted_at) || wentWithParent) return [];
      return [{ ...about, what: "deleted", by: deleted_by ?? "", at: deleted_at ?? at }];
    }
    if (created_at >= at) return [{ ...about, what: "added", by: thing.by ?? "", at: created_at }];
    if (setSince.length > 0) {
      const values = setSince.flatMap(([value]) => namesOfValues[value] ?? []);
      const detail = [about.detail, values.length > 0 ? `changed ${values.join(", ")}` : ""];
      const last = Math.max(...setSince.map(([, [setAt]]) => setAt));
      return [{ ...about, what: "changed", detail: joined(detail), by: "", at: last }];
    }
    if (inside(parent_id).some((id) => moved.has(id))) return [];
    return [{ ...about, what: "changed", by: "", at: Math.max(created_at, at) }];
  });

  const ofItem = (itemId: string) => ({
    words: nameOf(itemId),
    place: placeOf(items.get(itemId)?.parent_id ?? null),
    pictureId: null,
  });
  const ticks = sql
    .exec<{ item_id: string; occurrence: string; at: number; by: string | null; done: number }>(
      `SELECT last_ticks.item_id, last_ticks.occurrence, last_ticks.at, members.name AS by,
         ticks.id IS NOT NULL AS done, last_ticks.change_id
       FROM last_ticks LEFT JOIN ticks ON ticks.item_id = last_ticks.item_id
           AND ticks.occurrence = last_ticks.occurrence
         LEFT JOIN members ON members.id = ticks.done_by
       WHERE last_ticks.change_id IN (SELECT id FROM changes WHERE seq > ?)`,
      seq,
    )
    .toArray()
    .filter(({ item_id }) => items.has(item_id))
    .map(({ item_id, occurrence, at, by, done }): Written => {
      const what = done !== 0 ? "ticked" : "unticked";
      return { ...ofItem(item_id), what, detail: occurrence, by: by ?? "", at };
    });
  const dates = sql
    .exec<{ item_id: string; occurrence: string; starts: string; skipped: number; at: number }>(
      `SELECT item_id, occurrence, starts, skipped, at FROM occurrences
       WHERE change_id IN (SELECT id FROM changes WHERE seq > ?) OR at >= ?`,
      seq,
      at,
    )
    .toArray()
    .filter(({ item_id }) => items.has(item_id))
    .map(({ item_id, occurrence, starts, skipped, at }): Written => {
      const moved = `${occurrence} moved to ${starts.replace("T", " ")}`;
      const detail = skipped !== 0 ? `skipped on ${occurrence}` : moved;
      return { ...ofItem(item_id), what: "changed", detail, by: "", at };
    });
  const { currency } = sql.exec<{ currency: string }>("SELECT currency FROM household").one();
  const statements = sql
    .exec<{ item_id: string; on_day: string; balance: number; by: string | null; at: number }>(
      `SELECT debt_statements.item_id, debt_statements.on_day, debt_statements.balance,
         members.name AS by, debt_statements.set_at AS at
       FROM debt_statements LEFT JOIN members ON members.id = debt_statements.set_by
       WHERE debt_statements.seq > ?`,
      seq,
    )
    .toArray()
    .filter(({ item_id }) => items.has(item_id))
    .map(({ item_id, on_day, balance, by, at }): Written => {
      const detail = `balance of ${amountWords(balance, currency)} on ${on_day}`;
      return { ...ofItem(item_id), what: "changed", detail, by: by ?? "", at };
    });
  const drafts = sql
    .exec<{ name: string; by: string | null; made_at: number; closed_at: number | null }>(
      `SELECT budget_drafts.name, members.name AS by, budget_drafts.made_at, budget_drafts.closed_at
       FROM budget_drafts LEFT JOIN members ON members.id = budget_drafts.made_by
       WHERE budget_drafts.seq > ?1 OR budget_drafts.id IN
         (SELECT draft_id FROM budget_draft_changes WHERE budget_draft_changes.seq > ?1)`,
      seq,
    )
    .toArray()
    .map(({ name, by, made_at, closed_at }): Written => {
      const what = made_at >= at ? "added" : "changed";
      const detail = closed_at === null ? "a draft of the Budget" : "a draft of the Budget, closed";
      const about = { words: name, place: ["Budget"], pictureId: null, detail };
      return { ...about, what, by: by ?? "", at: closed_at ?? made_at };
    });

  return [...things, ...ticks, ...dates, ...statements, ...drafts].sort((a, b) => a.at - b.at);
}

function wordsOf({ words, is_picture }: Thing): string {
  const plain = plainText(words).trim();
  if (is_picture !== 0) return plain === "" ? "A picture" : `A picture: ${plain}`;
  return plain === "" ? "An empty line" : plain;
}

function joined(parts: string[]): string {
  return parts.filter((part) => part !== "").join(", ");
}
