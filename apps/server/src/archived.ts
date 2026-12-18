import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import type { Change } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { inJson, joinPageSpace } from "./rows";

/** Why the household refuses a change inside an archived space. */
export const spaceIsArchived = "This space is archived. Restore it to change it.";

/** Whether a change would change something inside an archived space the member sees: its name,
 *  colour or done tasks shown, its items and lines, their stickers on any page, or what's on its
 *  items' pages, or would move an item into it or out of it. Others' spaces never count. */
export function touchesArchivedSpace(
  sql: SqlStorage,
  memberId: string,
  change: Change["change"],
): boolean {
  const touched = spacesTouchedBy(change);
  if (touched.length === 0) return false;
  return (
    sql
      .exec(
        `SELECT 1 FROM spaces
         WHERE id IN (${touched.map(({ query }) => query).join(" UNION ALL ")}) AND archived = 1
           AND (owner_id IS NULL OR owner_id = ?)
         LIMIT 1`,
        ...touched.map(({ id }) => id),
        memberId,
      )
      .toArray().length > 0
  );
}

type SpacesOf = { query: string; id: string };

function spacesTouchedBy(change: Change["change"]): SpacesOf[] {
  const of = (query: string) => (id: string) => (id === "" ? [] : [{ query, id }]);
  const space = of("SELECT ?");
  const ofItem = of("SELECT space_id FROM items WHERE id = ?");
  const ofLine = of("SELECT space_id FROM list_lines WHERE id = ?");
  const ofStatement = of(
    `SELECT items.space_id FROM debt_statements JOIN items ON items.id = debt_statements.item_id
     WHERE debt_statements.id = ?`,
  );
  const ofSticker = of(
    `SELECT coalesce(items.space_id, spaces.id) FROM stickers
     LEFT JOIN items ON items.id = stickers.item_id
     JOIN pages ON pages.id = stickers.page_id ${joinPageSpace}
     WHERE stickers.id = ?`,
  );
  const ofPage = of(`SELECT spaces.id FROM pages ${joinPageSpace} WHERE pages.id = ?`);
  const ofGroup = of(
    `SELECT spaces.id FROM text_groups JOIN pages ON pages.id = text_groups.page_id
     ${joinPageSpace} WHERE text_groups.id = ?`,
  );
  const ofBlock = of(
    `SELECT spaces.id FROM text_blocks JOIN text_groups ON text_groups.id = text_blocks.group_id
     JOIN pages ON pages.id = text_groups.page_id ${joinPageSpace} WHERE text_blocks.id = ?`,
  );
  const ofStrokes = of(
    `SELECT spaces.id FROM strokes JOIN pages ON pages.id = strokes.page_id ${joinPageSpace}
     WHERE strokes.id IN ${inJson}`,
  );

  switch (change.case) {
    case undefined:
    case "spaceCreate":
    case "spaceSetArchived":
    case "draftCreate":
    case "draftRename":
    case "draftChange":
    case "draftUndoChange":
    case "draftUndoStatement":
    case "draftDiscard":
    case "draftApply":
    case "draftFromVersion":
      return [];
    case "spaceRename":
    case "spaceSetColour":
    case "spaceSetShowDone":
      return space(change.value.spaceId);
    case "pageCreate": {
      const { kind, itemId } = change.value;
      return kind === PageKind.ITEM ? ofItem(itemId) : [];
    }
    case "itemCreate":
      return space(change.value.spaceId);
    case "itemMove":
      return [...ofItem(change.value.itemId), ...space(change.value.spaceId)];
    case "itemSetParent":
      return [...ofItem(change.value.itemId), ...ofItem(change.value.parentId)];
    case "itemSetTitle":
    case "itemSetDescription":
    case "itemSetDate":
    case "itemSetTime":
    case "itemSetRepeat":
    case "itemSetKind":
    case "itemSetPosition":
    case "itemSetAmount":
    case "itemSetBudgetKind":
    case "itemSetPaidByHand":
    case "itemDelete":
    case "taskTick":
    case "taskUntick":
    case "eventSetTime":
    case "debtSetStatement":
      return ofItem(change.value.itemId);
    case "debtDeleteStatement":
      return ofStatement(change.value.statementId);
    case "stickerPlace":
      return [...ofItem(change.value.itemId), ...ofPage(change.value.pageId)];
    case "stickerMove":
    case "stickerRemove":
      return ofSticker(change.value.stickerId);
    case "textGroupCreate":
      return ofPage(change.value.pageId);
    case "textGroupMove":
    case "textGroupResize":
    case "textGroupDelete":
    case "textBlockCreate":
      return ofGroup(change.value.groupId);
    case "textBlockEdit":
    case "textBlockDelete":
      return ofBlock(change.value.blockId);
    case "textBlockMove":
      return [...ofBlock(change.value.blockId), ...ofGroup(change.value.groupId)];
    case "strokeAdd":
    case "pageDelete":
    case "pageSetGuides":
      return ofPage(change.value.pageId);
    case "strokeErase":
      return change.value.strokeIds.length === 0
        ? []
        : ofStrokes(JSON.stringify(change.value.strokeIds));
    case "listLineCreate":
      return [...space(change.value.spaceId), ...ofItem(change.value.parentId)];
    case "listLineEdit":
    case "listLineDelete":
    case "listLineToTask":
      return ofLine(change.value.lineId);
    case "listLineMove":
      return [...ofLine(change.value.lineId), ...ofItem(change.value.parentId)];
    case "taskToListLine":
      return ofItem(change.value.itemId);
    default:
      return change satisfies never;
  }
}
