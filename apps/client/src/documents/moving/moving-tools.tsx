import { useOpenThing } from "../frame/open-things";
import { useStore } from "../frame/store";
import { useEditor } from "../writing/editor-context";
import { AlongBottom } from "./along-bottom";
import { HeldCard } from "./held-card";
import { useHolding } from "./holding-context";
import { SelectionBar } from "./selection-bar";
import { SpacesRow } from "./spaces-row";

/** What shows over the page for the rows someone holds, or chose. */
export function MovingTools() {
  const holding = useHolding();
  const held = useStore(holding.held);
  const chosen = useStore(holding.chosen);
  const sending = useStore(holding.sending);
  useOpenThing("writing", held !== null || chosen !== null, () => holding.stop());
  useOpenThing("panel", sending, () => holding.sending.set(false));
  const { moves } = useEditor();
  const paper = (held ?? chosen)?.paper;
  if (!paper) return null;
  const showsSpaces = held ? moves.canSend(held.ids) : sending;
  return (
    <>
      {showsSpaces ? (
        <AlongBottom key="spaces">
          <SpacesRow pageId={paper.id} onChoose={(id) => holding.send(id)} />
        </AlongBottom>
      ) : chosen && !held ? (
        <AlongBottom key="chosen">
          <SelectionBar chosen={chosen} />
        </AlongBottom>
      ) : null}
      {held ? <HeldCard held={held} /> : null}
    </>
  );
}
