import { useRef, useState } from "react";
import { ItemPage } from "../frame/paper-page";
import { useStore } from "../frame/store";
import { useClock } from "../household/clock";
import { useHousehold, useRead, useView } from "../household/household-context";
import { itemFacts } from "../household/item-facts";
import { Document } from "../writing/document";
import { useEditor, useOn, useTyped } from "../writing/editor-context";
import { Paper } from "../writing/paper";
import { TypingField } from "../writing/typing-field";
import { ItemSentence } from "./item-sentence";
import { factsOfKind } from "./kinds";
import { sentenceOf } from "./sentence";

/** The page of a budget item: its name, what it is in one sentence, and what someone wrote about
 *  it. A bill paid by hand is ticked here as a task is. */
export function BudgetItemPage({ id }: { id: string }) {
  const [paper] = useState(() => new Paper(id, id, { onlyWords: true }));
  const clock = useClock();
  const editor = useEditor();
  const household = useHousehold();
  const found = useView((view) => {
    const item = view.item(id);
    if (!item?.budget) return null;
    const { name, mark, task, tickedBy, occurrence } = itemFacts(view, item, {
      clock,
      since: paper.since,
    });
    const { draft } = view;
    const planned = draft?.plan.item(id);
    return {
      ...{ name, mark, tickedBy, occurrence, parentId: item.parentId },
      mayTick: task && (!draft || planned?.task === true),
      isNew: draft !== null && planned?.title !== name,
      hue: factsOfKind(item.budget.kind).hue,
      sentence: sentenceOf(view, item, { today: clock.today, isPaid: tickedBy !== null }),
    };
  });
  const last = useRef(found);
  last.current = found ?? last.current;
  const isOn = useOn({ paper, id, isTitle: true }) !== null;
  const typed = useTyped(id);
  const writer = useRead(household.writers, () => household.writerOf(id));
  const isOnline = useStore(household.connection.online);
  const item = last.current;
  if (!item) return null;
  const { mark, hue, tickedBy, occurrence, sentence, mayTick, isNew } = item;
  const at = { paper, id, parentId: item.parentId, isTitle: true };
  const name = typed ?? writer?.typed?.text ?? item.name;
  const canWrite = found !== null && (isOn || writer === null) && (isOnline || editor.canWrite(id));
  return (
    <ItemPage
      id={id}
      name={name}
      hue="ochre"
      dab={hue}
      mark={mark}
      nameless="What is it?"
      pencilled={isNew}
      field={
        canWrite ? <TypingField at={at} shown={name} kind="itemTitle" label="Title" /> : undefined
      }
      {...(tickedBy === null ? {} : { tickedBy: household.penOf(tickedBy) })}
      {...(mayTick ? { onTick: () => editor.tick(id, occurrence, tickedBy === null) } : {})}
      facts={<ItemSentence at={at} sentence={sentence} />}
    >
      <Document paper={paper} />
    </ItemPage>
  );
}
