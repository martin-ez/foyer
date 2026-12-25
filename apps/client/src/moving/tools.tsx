import { HeldName } from "../calendar/held-name";
import { useStore } from "../frame/store";
import { OpenedPictures } from "../pictures/opened-picture";
import { WritingTools } from "../writing/writing-tools";
import { HeldCard } from "./held-card";
import { useHolding } from "./holding-context";
import { MovingTools } from "./moving-tools";
import { SortingTools } from "./sorting-tools";

/** What shows over a page for what someone does there: writing, moving rows, or sorting the
 *  Inbox. */
export function Tools() {
  return (
    <>
      <WritingTools />
      <MovingTools />
      <SortingTools />
    </>
  );
}

/** What shows over the whole screen: the row or the name of what someone holds, and the picture they opened. */
export function OverAll() {
  const held = useStore(useHolding().held);
  return (
    <>
      {held ? <HeldCard held={held} /> : null}
      <HeldName />
      <OpenedPictures />
    </>
  );
}
