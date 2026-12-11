import { Input, type Stroke, Tool } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import {
  type EraserMoved,
  isSimulator,
  PencilView,
  type PencilViewHandle,
  type StrokeDrawn,
} from "../../modules/foyer-ink";
import { MenuPanel, PictureMenu } from "../design/menu";
import type { PictureName } from "../design/pictures";
import { choice, chosen, text } from "../design/styles";
import { colours, lines, radii, sizes, spacing } from "../design/tokens";
import type { Point } from "../page/sheet-camera";
import { useWriting } from "../page/writing";
import { handleDevLink } from "../shell/dev-links";
import type { HouseholdSync } from "../sync/household-sync";
import { eraserReach, strokesCrossedOn } from "./eraser";
import { type ShownInk, writtenOn } from "./ink-from";
import { defaultInkSize } from "./ink-width";
import { inkColours, type PencilChoice, usePencilChoice } from "./pencil-choice";
import { samplesInPieces } from "./stroke-pieces";

/** The Apple Pencil's view over a page. It adds what the pen writes, on the page, or on another
 *  page the page shows in a box, `inkFrom`, that the stroke lies wholly within, and erases the
 *  strokes the eraser passes over, of either, hiding them with `onErasing` until it lifts. */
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
  const writing = useWriting();
  const [drawnUpTo, setDrawnUpTo] = useState(0);
  const [handoffDelay, setHandoffDelay] = useState(0);
  useEffect(() => {
    if (!__DEV__) return;
    return handleDevLink("delay-handoff", (params) => setHandoffDelay(Number(params.get("ms"))));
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
  const pass = useRef<{ erased: Set<string>; at: Point } | null>(null);

  const add = ({ nativeEvent: drawn }: { nativeEvent: StrokeDrawn }) => {
    writing?.wrote();
    const written = writtenOn(pageId, inkFrom, drawn);
    for (const samples of samplesInPieces(written.samples)) {
      sync.addStroke(written.pageId, {
        drawnAt: drawn.drawnAt,
        input: drawn.input === "pencil" ? Input.PENCIL : Input.FINGER,
        tool: drawn.tool === "monoline" ? Tool.MONOLINE : Tool.PEN,
        colour: drawn.colour,
        size: drawn.size,
        samples,
      });
    }
    setDrawnUpTo(drawn.handoff);
  };

  const erase = ({ nativeEvent: { phase, x, y, zoom } }: { nativeEvent: EraserMoved }) => {
    writing?.wrote();
    const at = { x, y };
    if (phase === "start") pass.current = { erased: new Set(), at };
    const current = pass.current;
    if (!current) return;
    const left = (on: readonly Stroke[]) => on.filter(({ id }) => !current.erased.has(id));
    const page = {
      strokes: left(strokes),
      shown: inkFrom.map((shown) => ({ ...shown, strokes: left(shown.strokes) })),
    };
    for (const id of strokesCrossedOn(page, current.at, at, eraserReach / zoom)) {
      current.erased.add(id);
    }
    current.at = at;
    if (phase === "end") {
      sync.eraseStrokes([...current.erased]);
      pass.current = null;
      onErasing(new Set());
    } else {
      onErasing(new Set(current.erased));
    }
  };

  return (
    <PencilView
      ref={pencil}
      style={styles.fill}
      tool={choice.tool}
      colour={choice.colour}
      size={defaultInkSize}
      mouseDraws={choice.mouseDraws}
      onStrokeDrawn={add}
      onErase={erase}
    />
  );
}

/** Whether the Apple Pencil writes on this device's pages, as it does on the iPad. */
export const pencilWrites = true;

type ToolChoice = { tool: PencilChoice["tool"]; label: string; picture: PictureName };

const pen: ToolChoice = { tool: "pen", label: "Pen", picture: "pen" };

const tools: ToolChoice[] = [
  pen,
  { tool: "monoline", label: "Even line", picture: "evenLine" },
  { tool: "eraser", label: "Eraser", picture: "eraser" },
];

/** The Pencil's tools, as a picture among a page's tools in its bar: the tool chosen, drawn in
 *  its ink, which opens `InkBar` under it while `open`, and closes once a tool or an ink is
 *  chosen. */
export function PencilMenu({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const [choice] = usePencilChoice();
  const chosenTool = tools.find(({ tool }) => tool === choice.tool) ?? pen;
  const ink = inkColours.find(({ colour }) => colour === choice.colour) ?? inkColours[0];
  const erasing = choice.tool === "eraser";
  return (
    <PictureMenu
      label={`The Pencil: ${chosenTool.label}${erasing ? "" : `, ${ink.name} ink`}`}
      picture={chosenTool.picture}
      colour={erasing ? colours.strong : hexOf(ink.colour)}
      open={open}
      onToggle={onToggle}
    >
      <MenuPanel heading="The Pencil">
        <InkBar onChosen={onToggle} />
      </MenuPanel>
    </PictureMenu>
  );
}

/** The Pencil's tools: a pen, a line of even width or the eraser, and the ink's colour, each
 *  telling `onChosen` once it's chosen. In the simulator, also a switch to draw with the mouse
 *  instead of the Pencil. */
export function InkBar({ onChosen }: { onChosen?: () => void }) {
  const [choice, choose] = usePencilChoice();
  return (
    <View style={styles.bar}>
      {tools.map(({ tool, label }) => (
        <Pressable
          key={tool}
          accessibilityRole="button"
          accessibilityState={{ selected: choice.tool === tool }}
          onPress={() => {
            choose({ tool });
            onChosen?.();
          }}
          style={[styles.tool, choice.tool === tool && styles.chosen]}
        >
          <Text style={styles.label}>{label}</Text>
        </Pressable>
      ))}
      {inkColours.map(({ name, colour }) => (
        <Pressable
          key={name}
          accessibilityRole="button"
          accessibilityLabel={`${name} ink`}
          hitSlop={(sizes.touchTarget - sizes.mark.medium) / 2}
          accessibilityState={{ selected: choice.colour === colour && choice.tool !== "eraser" }}
          onPress={() => {
            choose({ colour, tool: choice.tool === "eraser" ? "pen" : choice.tool });
            onChosen?.();
          }}
          style={[
            styles.swatch,
            { backgroundColor: hexOf(colour) },
            choice.colour === colour && styles.chosenSwatch,
          ]}
        />
      ))}
      {isSimulator ? (
        <View style={styles.mouse}>
          <Text
            style={styles.label}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            Draw with the mouse
          </Text>
          <Switch
            accessibilityLabel="Draw with the mouse"
            value={choice.mouseDraws}
            onValueChange={(mouseDraws) => choose({ mouseDraws })}
          />
        </View>
      ) : null}
    </View>
  );
}

function hexOf(colour: number): string {
  return `#${colour.toString(16).padStart(6, "0")}`;
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0, pointerEvents: "box-none" },
  bar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.small,
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.small,
  },
  tool: { ...choice, borderRadius: radii.sticker },
  label: text.message,
  chosen,
  swatch: { width: sizes.mark.medium, height: sizes.mark.medium, borderRadius: radii.round },
  chosenSwatch: { borderWidth: lines.stroke, borderColor: colours.page },
  mouse: { flexDirection: "row", alignItems: "center", gap: spacing.small, marginLeft: "auto" },
});
