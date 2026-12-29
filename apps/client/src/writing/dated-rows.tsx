import type { DatedItem } from "@foyer/shared";
import { use, useLayoutEffect, useRef } from "react";
import { View } from "react-native";
import { PagePartsContext } from "../frame/parts";
import { useStore } from "../frame/store";
import { useClock } from "../household/clock";
import { useRead, useView } from "../household/household-context";
import { type DatedFacts, datedFacts, itemFacts, placeOf } from "../household/item-facts";
import type { Clock, HouseholdView } from "../household/view";
import { heldNotPicked } from "../moving/use-holds";
import { useEditor } from "./editor-context";
import { Gliding } from "./gliding";
import type { Paper } from "./paper";
import { DatedRow, Row } from "./row";

/** Takes what someone adds to the day a page shows, for as long as it's on the screen. */
export function useAddsHere(paper: Paper) {
  const editor = useEditor();
  useLayoutEffect(() => {
    editor.shown(paper);
    return () => editor.left(paper);
  }, [editor, paper]);
}

/** Takes what someone adds, as `useAddsHere` does, for as long as this is drawn. */
export function AddsHere({ paper }: { paper: Paper }) {
  useAddsHere(paper);
  return null;
}

/** What a list of the day a page shows has: what `read` gives, with the row someone is adding at its
 *  end. A row they type in stays where it is until they stop, even when it's for another day by
 *  then. */
export function useDatedRows(
  paper: Paper,
  read: (view: HouseholdView, clock: Clock) => readonly DatedItem[],
): DatedFacts[] {
  const clock = useClock();
  const editor = useEditor();
  const typed = useRead(editor.on, (on) =>
    on?.paper === paper && !editor.isAtHour(on.id) ? on.id : null,
  );
  const day = paper.day ?? clock.today;
  const last = useRef<readonly DatedFacts[]>([]);
  const rows = useView(({ asPlanned: view }) => {
    const dates = read(view, clock);
    const shown = dates.map((date) => datedFacts(view, date, { clock, day }));
    const item = typed === null ? undefined : view.item(typed);
    if (!item) return shown;
    const isAdded = editor.isAdded(item.id);
    const wasAt = last.current.findIndex(({ id }) => id === item.id);
    if (!isAdded && wasAt < 0) return shown;
    const facts =
      shown.find(({ id }) => id === item.id) ??
      itemFacts(view, item, { clock, since: paper.since, list: "mixed" });
    const place = isAdded ? item.id : (last.current[wasAt]?.place ?? item.id);
    const others = shown.filter(({ id }) => id !== item.id);
    const at = isAdded ? others.length : wasAt;
    const typedIn = { isToCome: false, overAt: null, ...facts, place, parentId: item.parentId };
    return [...others.slice(0, at), typedIn, ...others.slice(at)];
  });
  useLayoutEffect(() => {
    last.current = rows;
  }, [rows]);
  return rows;
}

/** The rows of a list of a day, each with the tasks inside it under it once it's unfolded. */
export function DatedRows({ paper, rows }: { paper: Paper; rows: readonly DatedFacts[] }) {
  const parts = use(PagePartsContext);
  const unfolded = useStore(paper.unfolded);
  const inside = useView((view) =>
    rows.map(({ id, place }) =>
      unfolded.has(place)
        ? view.rowsIn(id).flatMap((row) => (row.is === "item" ? [row.id] : []))
        : [],
    ),
  );
  const drawn = rows.map((item, index) => ({
    item,
    inside: (inside[index] ?? []).map((id) => ({ id, place: placeOf(id, item.place) })),
  }));
  return (
    <View style={heldNotPicked}>
      <Gliding
        paper={paper}
        rowIds={drawn.flatMap(({ item, inside }) => [
          item.place,
          ...inside.map(({ place }) => place),
        ])}
        parts={parts}
      >
        {drawn.flatMap(({ item, inside }) => [
          <DatedRow key={item.place} paper={paper} item={item} />,
          ...inside.map(({ id, place }) => (
            <Row
              key={place}
              paper={paper}
              id={id}
              parentId={item.id}
              number={null}
              alone={false}
              place={place}
            />
          )),
        ])}
      </Gliding>
    </View>
  );
}
