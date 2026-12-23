import { Entering } from "../design/entering";
import { track } from "../design/moved-look";
import { paces } from "../design/tokens";
import { useOpenThing } from "../frame/open-things";
import { useStore } from "../frame/store";
import { useEditor } from "../writing/editor-context";
import { HeldCard } from "./held-card";
import { useHolding } from "./holding-context";
import { SelectionBar } from "./selection-bar";
import { SpacesRow } from "./spaces-row";

const rising = { translateY: track(12, 0), opacity: track(0, 1) };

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
        <Entering key="spaces" look={rising} pace={paces.message} style={styles.along}>
          <SpacesRow pageId={paper.id} onChoose={(id) => holding.send(id)} />
        </Entering>
      ) : chosen && !held ? (
        <Entering key="chosen" look={rising} pace={paces.message} style={styles.along}>
          <SelectionBar chosen={chosen} />
        </Entering>
      ) : null}
      {held ? <HeldCard held={held} /> : null}
    </>
  );
}

const styles = {
  along: { position: "absolute", left: 0, right: 0, bottom: 0 },
} as const;
