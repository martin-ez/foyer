import { isIsoDate } from "@foyer/shared/documents";
import { factsOfKind, kindAt } from "../budget/kinds";
import type { Mark } from "../design/mark";
import { ItemMark, SpaceMark } from "../design/marks";
import { useFrame } from "../frame/frame-context";
import { useClock } from "./clock";
import { useView } from "./household-context";
import { iconOfSpace, itemFacts } from "./item-facts";
import type { Clock, HouseholdView } from "./view";

/** The mark a page is known by: an item's own, a leaf for a day of the calendar, or for a place, its
 *  icon or a tab in its colour. */
export function PageMark({ id }: { id: string }) {
  const clock = useClock();
  const { hue, kind } = useFrame().library.useFacts(id) ?? { hue: "inbox", kind: "place" };
  const mark = useView((view) => markIn(view, id, clock));
  const icon = useView((view) => iconOfSpace(view, id));
  if (mark) return <ItemMark mark={mark} hue={hue} />;
  if (kind === "item") return <ItemMark mark={{ kind: "page" }} hue={hue} />;
  return <SpaceMark icon={icon} hue={hue} />;
}

function markIn(view: HouseholdView, id: string, clock: Clock): Mark | null {
  if (isIsoDate(id)) return { kind: "day", day: Number(id.slice(8)) };
  const budgetKind = kindAt(id)?.kind ?? view.rows.line.get(id)?.budgetKind;
  if (budgetKind) return { kind: "square", hue: factsOfKind(budgetKind).hue };
  const item = view.item(id);
  return item && !item.space ? itemFacts(view, item, { clock, since: longAgo }).mark : null;
}

const longAgo = Number.POSITIVE_INFINITY;
