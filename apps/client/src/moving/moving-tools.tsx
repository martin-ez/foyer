import { use } from "react";
import { useOpenThing } from "../frame/open-things";
import { ColumnsContext } from "../frame/over-page";
import { useStore } from "../frame/store";
import { useEditor } from "../writing/editor-context";
import { AlongBottom } from "./along-bottom";
import { useHolding } from "./holding-context";
import { SelectionBar } from "./selection-bar";
import { SpacesRow } from "./spaces-row";

/** What shows along the bottom for the rows someone holds, or chose. */
export function MovingTools() {
  const holding = useHolding();
  const held = useStore(holding.held);
  const isOnHours = useStore(holding.isOnHours);
  const chosen = useStore(holding.chosen);
  const sending = useStore(holding.sending);
  const dating = useStore(holding.dating);
  useOpenThing("writing", held !== null || chosen !== null, () => holding.stop());
  useOpenThing("panel", sending, () => holding.sending.set(false));
  useOpenThing("panel", dating, () => holding.dating.set(false));
  const { moves } = useEditor();
  const isBeside = use(ColumnsContext) !== null;
  const paper = (held ?? chosen)?.paper;
  if (!paper) return null;
  const showsSpaces = held ? !isBeside && !isOnHours && moves.canSend(held.ids) : sending;
  return (
    <>
      {showsSpaces ? (
        <AlongBottom key="spaces" page={paper.pageId}>
          <SpacesRow paper={paper} onChoose={(id) => holding.send(id)} />
        </AlongBottom>
      ) : chosen && !held ? (
        <AlongBottom key="chosen" page={paper.pageId}>
          <SelectionBar chosen={chosen} />
        </AlongBottom>
      ) : null}
    </>
  );
}
