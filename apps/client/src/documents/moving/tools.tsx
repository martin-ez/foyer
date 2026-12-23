import { WritingTools } from "../writing/writing-tools";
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
