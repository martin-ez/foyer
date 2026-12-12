import type { Box, PageSize } from "@foyer/shared";
import { type ReactNode, useMemo, useRef } from "react";
import { useLayout } from "../design/styles";
import { type PaperChange, PaperChangeContext } from "../page/paper-change";
import { boxOnScreen, dayUnder, gatheredSpan } from "./calendar-moves";
import type { CalendarView } from "./calendar-view";
import { usePinchMoves } from "./moving";

/** Lets two fingers move between the Calendar's papers from the fitted size of `view`'s page,
 *  `children`, of `size`: a pinch gathers a day into its week and a week into its month, and a
 *  spread on one of its `days` opens that day, out of where it lies under the fingers. */
export function PinchesBetweenPapers({
  view,
  size,
  days,
  onView,
  children,
}: {
  view: CalendarView;
  size: PageSize;
  days?: readonly { date: string; box: Box }[];
  onView: (view: CalendarView) => void;
  children: ReactNode;
}) {
  const { wide } = useLayout();
  const { from } = usePinchMoves();
  const latest = useRef({ view, size, days, onView, wide, from });
  latest.current = { view, size, days, onView, wide, from };
  const { span } = view;
  const change = useMemo<PaperChange>(
    () => ({
      gathers: gatheredSpan(span) !== null,
      opens: span !== "day",
      gather: (shown) => {
        const { view, onView, from } = latest.current;
        const gathered = gatheredSpan(view.span);
        if (!gathered) return false;
        from(shown);
        onView({ span: gathered, date: view.date });
        return true;
      },
      open: (at, shown) => {
        const { size, days, onView, from, wide } = latest.current;
        const day = dayUnder(days ?? [], at);
        if (!day) return false;
        from(boxOnScreen(shown, size, day.box));
        onView(
          wide ? { span: "day", date: day.date } : { span: "day", date: day.date, page: true },
        );
        return true;
      },
    }),
    [span],
  );
  return <PaperChangeContext value={change}>{children}</PaperChangeContext>;
}
