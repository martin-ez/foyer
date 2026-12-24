import { whenStill } from "../design/stillness";
import type { PageParts } from "../frame/parts";
import { clock } from "../household/clock";
import type { Household } from "../household/household";
import type { Holding } from "../moving/holding";
import type { Editor } from "./editor";
import type { Paper } from "./paper";

const staysFor = 4_000;

/** What says whether someone is using a page. */
export type InUse = {
  editor: Editor;
  holding: Holding;
  parts: Pick<PageParts, "opened" | "inSight">;
};

/** Puts away what gets done on the page of a space that hides its done tasks, once nobody has done
 *  anything there for a few seconds, until the function it gives is called. It waits while someone
 *  is on a done task or has its page open, or holds or chose rows. */
export function putsAwayDone(
  paper: Paper,
  household: Household,
  { editor, holding, parts }: InUse,
): () => void {
  let drop = () => {};
  let last: number | null = null;
  const isDoneHere = (id = "") => {
    const view = household.view.get();
    const item = view.item(id);
    return item && view.tickNow(item, clock.get()) !== null && !paper.leavesOut(view, id);
  };
  const isInUse = () => {
    const [on, held, chosen] = [editor.on.get(), holding.held.get(), holding.chosen.get()];
    return (
      !parts.inSight.get() ||
      held?.paper === paper ||
      chosen?.paper === paper ||
      (on?.paper === paper && isDoneHere(on.id)) ||
      isDoneHere(parts.opened.get()?.id)
    );
  };
  const putAway = () => {
    if (!isInUse()) paper.putAway(household.view.get());
  };
  const wait = () => {
    drop();
    if (last === null) return;
    const timer = setTimeout(() => {
      drop = whenStill(putAway);
    }, staysFor);
    drop = () => clearTimeout(timer);
  };
  const look = () => {
    const view = household.view.get();
    const now = paper.hidesDone(view) ? paper.lastDone(view) : null;
    if (now === last) return;
    last = now;
    wait();
  };
  look();
  const stops = [
    household.view.follow(look),
    paper.putAwayAt.follow(look),
    ...[editor.on, holding.held, holding.chosen, parts.opened, parts.inSight].map((store) =>
      store.follow(wait),
    ),
  ];
  return () => {
    drop();
    for (const stop of stops) stop();
  };
}
