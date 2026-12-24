import { plainText } from "@foyer/shared/documents";
import type { ReactNode } from "react";
import { factsOfKind } from "../budget/kinds";
import { Money } from "../budget/money";
import { ItemRow, SpaceRow } from "../frame/item-row";
import type { Found } from "../frame/library";
import { FoundPicture } from "../pictures/found-picture";
import { pictureOf } from "../pictures/picture-of";
import { useEditor } from "../writing/editor-context";
import { useClock } from "./clock";
import { useHousehold, useView } from "./household-context";
import { hueOf, iconOfSpace, itemFacts, spaceName } from "./item-facts";

type FoundProps = { found: Found; onOpen: () => void };

/** What search found: an item with the space it's in, a space with who sees it, or a heading of the
 *  Budget. When a picture in it matches best, that shows at the end of the row. A task can be ticked
 *  here. */
export function FoundRow(props: FoundProps) {
  const { id } = props.found;
  const kind = useView((view) => {
    const item = view.item(id);
    if (item) return item.space ? "space" : "item";
    return view.rows.line.has(id) ? "heading" : null;
  });
  if (kind === "space") return <FoundSpace {...props} />;
  if (kind === "item") return <FoundItem {...props} />;
  return kind && <FoundHeading {...props} />;
}

function FoundItem({ found: { id, inName, line }, onOpen }: FoundProps) {
  const clock = useClock();
  const editor = useEditor();
  const household = useHousehold();
  const facts = useView((view) => {
    const item = view.item(id);
    if (!item) return null;
    const isArchived = view.item(item.spaceId)?.space?.archived;
    const facts = itemFacts(view, item, { clock, since: longAgo });
    const name = `${spaceName(view, item.spaceId)}${isArchived ? ", archived" : ""}`;
    return { ...facts, space: { name, hue: facts.hue } };
  });
  const picture = useFoundPicture(line);
  if (!facts) return null;
  const { name, hue, mark, task, tickedBy, occurrence, details, space, amount } = facts;
  return (
    <ItemRow
      id={id}
      name={name}
      hue={hue}
      mark={mark}
      marked={inName}
      said={line}
      details={{ ...details, space, spaceFirst: true }}
      aside={
        <>
          {amount ? <Money two={{ now: amount, was: null }} kind="amount" /> : null}
          {picture}
        </>
      }
      {...(tickedBy === null ? {} : { tickedBy: household.penOf(tickedBy) })}
      {...(task ? { onTick: () => editor.tick(id, occurrence, tickedBy === null) } : {})}
      onOpen={onOpen}
    />
  );
}

const longAgo = Number.POSITIVE_INFINITY;

function FoundSpace({ found: { id, inName, line }, onOpen }: FoundProps) {
  const { says, ...space } = useView((view) => {
    const { shared, archived } = view.item(id)?.space ?? {};
    const says = archived ? "Archived" : shared ? "Shared" : "Only you";
    return { name: spaceName(view, id), hue: hueOf(view, id), icon: iconOfSpace(view, id), says };
  });
  const picture = useFoundPicture(line);
  return (
    <SpaceRow {...space} says={says} marked={inName} said={line} aside={picture} onOpen={onOpen} />
  );
}

function useFoundPicture(at: Found["line"]): ReactNode {
  const picture = useView(({ rows }) => {
    const line = rows.line.get(at?.id ?? "");
    return line ? pictureOf(line) : null;
  });
  return picture && <FoundPicture picture={picture} />;
}

function FoundHeading({ found: { id, inName }, onOpen }: FoundProps) {
  const { name, hue } = useView((view) => {
    const { text = "", budgetKind = 0 } = view.rows.line.get(id) ?? {};
    return { name: plainText(text), hue: factsOfKind(budgetKind).hue };
  });
  return (
    <ItemRow
      id={id}
      name={name}
      hue={hue}
      mark={{ kind: "page" }}
      marked={inName}
      details={{ space: { name: "Budget", hue: "ochre" } }}
      onOpen={onOpen}
    />
  );
}
