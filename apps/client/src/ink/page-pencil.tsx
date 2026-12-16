import { Input, type Stroke, Tool } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import {
  type EraserMoved,
  isSimulator,
  type PencilTool,
  PencilView,
  type PencilViewHandle,
  type StrokeDrawn,
  type ToolChosen,
} from "../../modules/foyer-ink";
import { handleDevLink } from "../shell/dev-links";
import { useCovered } from "../shell/in-front";
import type { HouseholdSync } from "../sync/household-sync";
import type { ShownInk } from "./ink-from";
import { defaultInkSize } from "./ink-width";
import { useInkWriting } from "./ink-writing";
import { penTouched, usePenSeen } from "./pen-seen";
import { choosePencil, inkNamed, inks, usePencilChoice } from "./pencil-choice";

/** The Apple Pencil's view over a page. It adds what the pen writes, on the page, or on another
 *  page the page shows in a box, `inkFrom`, that the stroke lies wholly within, and erases the
 *  strokes the eraser passes over, of either, hiding them with `onErasing` until it lifts. Once
 *  this iPad has seen a Pencil, iPadOS's palette of its tools shows over the page while nothing
 *  lies in front of it; in the simulator, which has no Pencil, it always does. */
export function PagePencil({
  pageId,
  strokes,
  inkFrom = [],
  sync,
  onErasing,
}: {
  pageId: string;
  strokes: readonly Stroke[];
  inkFrom?: readonly ShownInk[];
  sync: HouseholdSync;
  onErasing: (strokeIds: ReadonlySet<string>) => void;
}) {
  const pencil = useRef<PencilViewHandle>(null);
  const [choice] = usePencilChoice();
  const chosenNow = useRef(choice);
  chosenNow.current = choice;
  const seen = usePenSeen();
  const covered = useCovered();
  const { add, erase } = useInkWriting({ pageId, strokes, inkFrom, sync, onErasing });
  const [drawnUpTo, setDrawnUpTo] = useState(0);
  const [handoffDelay, setHandoffDelay] = useState(0);
  useEffect(() => {
    if (!__DEV__) return;
    const unhandleDelay = handleDevLink("delay-handoff", (params) =>
      setHandoffDelay(Number(params.get("ms"))),
    );
    const unhandlePencil = handleDevLink("pencil", (params) => {
      const tool = toolNamed(params.get("tool"));
      const colour = inkNamed(params.get("ink"));
      const mouse = params.get("mouse");
      if (mouse !== null) choosePencil({ mouseDraws: mouse === "1" });
      if (tool || colour !== undefined) {
        const now = chosenNow.current;
        void pencil.current?.chooseTool(tool ?? now.tool, colour ?? now.colour);
      }
    });
    return () => {
      unhandleDelay();
      unhandlePencil();
    };
  }, []);
  useEffect(() => {
    if (drawnUpTo === 0) return;
    if (!handoffDelay) {
      pencil.current?.strokeDrawn(drawnUpTo);
      return;
    }
    const timer = setTimeout(() => pencil.current?.strokeDrawn(drawnUpTo), handoffDelay);
    return () => clearTimeout(timer);
  }, [drawnUpTo, handoffDelay]);

  const added = ({ nativeEvent: drawn }: { nativeEvent: StrokeDrawn }) => {
    add({
      ...drawn,
      input: drawn.input === "pencil" ? Input.PENCIL : Input.FINGER,
      tool: drawn.tool === "monoline" ? Tool.MONOLINE : Tool.PEN,
    });
    setDrawnUpTo(drawn.handoff);
  };

  const erased = ({ nativeEvent: { phase, x, y, zoom } }: { nativeEvent: EraserMoved }) =>
    erase({ phase, at: { x, y }, zoom });

  const chosen = ({ nativeEvent: { tool, colour } }: { nativeEvent: ToolChosen }) =>
    choosePencil(colour === undefined ? { tool } : { tool, colour });

  return (
    <PencilView
      ref={pencil}
      style={styles.fill}
      tool={choice.tool}
      colour={choice.colour}
      size={defaultInkSize}
      mouseDraws={choice.mouseDraws}
      showsTools={(seen || isSimulator) && !covered}
      inks={inks}
      onStrokeDrawn={added}
      onErase={erased}
      onPencilSeen={penTouched}
      onToolChosen={chosen}
      onMouseDrawsChosen={({ nativeEvent }) => choosePencil({ mouseDraws: nativeEvent.mouseDraws })}
    />
  );
}

function toolNamed(name: string | null): PencilTool | undefined {
  return name === "pen" || name === "monoline" || name === "eraser" ? name : undefined;
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0, pointerEvents: "box-none" },
});
