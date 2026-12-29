import { use, useLayoutEffect, useMemo } from "react";
import { addGround } from "../calendar/day-grounds";
import { useColumn } from "../frame/column";
import { PlacePage } from "../frame/paper-page";
import { PagePartsContext } from "../frame/parts";
import { useHolds } from "../moving/use-holds";
import { useAddsHere } from "../writing/dated-rows";
import { Paper } from "../writing/paper";
import { useClock } from "./clock";
import { longDayWords } from "./date-words";
import { TodayList } from "./today-list";
import { TodayOnPhone } from "./today-on-phone";

/** What the household has to do and where it has to be today, from wherever it lives. On a wide
 *  screen its hours are beside it, and on a phone they take the place of its list. */
export function TodayPage() {
  return useColumn() === null ? <TodayOnPhone /> : <TodayInColumn />;
}

function TodayInColumn() {
  const { today } = useClock();
  const parts = use(PagePartsContext);
  const paper = useMemo(() => new Paper("today", "today", { day: today }), [today]);
  useAddsHere(paper);
  useHolds(paper, parts);
  useLayoutEffect(() => {
    if (!parts.scroll) return;
    return addGround({ over: "list", day: today, element: parts.scroll });
  }, [parts, today]);
  return (
    <PlacePage seed="today" name="Today" hue="today" beside={longDayWords(today)}>
      <TodayList paper={paper} />
    </PlacePage>
  );
}
