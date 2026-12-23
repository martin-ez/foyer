import { WritingTools } from "../writing/writing-tools";
import { MovingTools } from "./moving-tools";

/** What shows over a page for what someone does there: writing, or moving rows. */
export function Tools() {
  return (
    <>
      <WritingTools />
      <MovingTools />
    </>
  );
}
