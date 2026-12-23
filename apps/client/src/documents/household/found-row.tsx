import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { MoreInside } from "../design/marks";
import { ItemRow, SpaceRow } from "../frame/item-row";
import { useEditor } from "../writing/editor-context";
import { useClock } from "./clock";
import { useHousehold, useView } from "./household-context";
import { hueOf, itemFacts, type List } from "./item-facts";

/** An item in a list of its own, such as Today, with where it is. `since` is when the list opened,
 *  in milliseconds since 1970, and `onOpen` opens it some other way than over the page. */
export function ListedItem({
  id,
  list,
  since,
  onOpen,
}: {
  id: string;
  list: List;
  since: number;
  onOpen?: () => void;
}) {
  const clock = useClock();
  const editor = useEditor();
  const household = useHousehold();
  const facts = useView((view) => {
    const item = view.item(id);
    return item ? itemFacts(view, item, { clock, since, list }) : null;
  });
  if (!facts) return null;
  const { name, hue, mark, task, tickedBy, occurrence, details, inside } = facts;
  return (
    <ItemRow
      id={id}
      name={name}
      hue={hue}
      mark={mark}
      way="link"
      details={details}
      aside={inside === "nothing" ? null : <MoreInside />}
      {...(tickedBy === null ? {} : { tickedBy: household.penOf(tickedBy) })}
      {...(task ? { onTick: () => editor.tick(id, occurrence, tickedBy === null) } : {})}
      {...(onOpen ? { onOpen } : {})}
    />
  );
}

const longAgo = Number.POSITIVE_INFINITY;

/** What search found: an item with where it is, or a space. */
export function FoundRow({ id, onOpen }: { id: string; onOpen: () => void }) {
  const space = useView((view) => {
    const item = view.item(id);
    if (!item?.space) return null;
    const { kind, shared } = item.space;
    const isInbox = kind === SpaceKind.INBOX;
    return { name: isInbox ? "Inbox" : item.title, hue: hueOf(view, id), shared };
  });
  if (!space) return <ListedItem id={id} list="mixed" since={longAgo} onOpen={onOpen} />;
  const { name, hue, shared } = space;
  return <SpaceRow name={name} hue={hue} says={shared ? "Shared" : "Only you"} onOpen={onOpen} />;
}
