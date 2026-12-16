import type { Stroke } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Canvas, Group, Skia } from "react-native-skia";
import { useLayout } from "../design/styles";
import { spacing } from "../design/tokens";
import { type PenListener, type PenPoint, usePenSheet } from "../page/pen-sheet";
import { useCovered } from "../shell/in-front";
import type { HouseholdSync } from "../sync/household-sync";
import { InkDrawing } from "./ink-drawing";
import type { ShownInk } from "./ink-from";
import { InkPalette } from "./ink-palette";
import { defaultInkSize } from "./ink-width";
import { useInkWriting } from "./ink-writing";
import { penTouched, usePenSeen } from "./pen-seen";
import { PenStroke, strokeOf } from "./pen-stroke";
import { usePencilChoice } from "./pencil-choice";

/** How long a stroke a pen lifted stays drawn over the page once the page has it, while the page
 *  draws its ink again, in milliseconds; and how long at most, if the page never shows it. */
const drawnAgainWithin = 300;
const shownWithin = 3000;

type Lifted = { ids: readonly string[]; stroke: Stroke; liftedAt: number; shownAt: number | null };

type Pen = { stroke: PenStroke } | { erasing: PenPoint };

const noInk: readonly ShownInk[] = [];

/** A pen over a page on the web, such as a drawing tablet's or a touch screen's. It writes from its
 *  first touch, as the Apple Pencil does on the iPad: it adds what it writes, on the page, or on
 *  another page the page shows in a box, `inkFrom`, that the stroke lies wholly within, and erases
 *  the strokes the eraser, or the pen's own eraser, passes over, of either, hiding them with
 *  `onErasing` until it lifts. Once the browser has seen a pen, its tools show at the page's foot
 *  while nothing lies in front of it. Phones show ink but never write it. */
export function PagePencil({
  pageId,
  strokes,
  inkFrom = noInk,
  sync,
  onErasing,
}: {
  pageId: string;
  strokes: readonly Stroke[];
  inkFrom?: readonly ShownInk[];
  sync: HouseholdSync;
  onErasing: (strokeIds: ReadonlySet<string>) => void;
}) {
  const sheet = usePenSheet();
  const [choice] = usePencilChoice();
  const seen = usePenSeen();
  const covered = useCovered();
  const writes = useLayout().device !== "phone";
  const { add, erase } = useInkWriting({ pageId, strokes, inkFrom, sync, onErasing });
  const [drawing, setDrawing] = useState<Stroke | null>(null);
  const [lifted, setLifted] = useState<readonly Lifted[]>([]);
  const pen = useRef<Pen | null>(null);
  const latest = useRef({ choice, writes: writes && !covered, add, erase, pageId });
  latest.current = { choice, writes: writes && !covered, add, erase, pageId };

  const listen = sheet?.listen;
  useEffect(() => {
    if (!listen) return;
    const hear: PenListener = ({ phase, points, erasing, zoom }) => {
      const now = latest.current;
      const current = pen.current;
      const last = points.at(-1);
      if (phase === "down") {
        if (!now.writes || !last) return false;
        penTouched();
        if (erasing || now.choice.tool === "eraser") {
          pen.current = { erasing: last };
          now.erase({ phase: "start", at: last, zoom });
          return true;
        }
        const tool = now.choice.tool === "monoline" ? "monoline" : "pen";
        const brush = { tool, colour: now.choice.colour, size: defaultInkSize } as const;
        const stroke = new PenStroke(last, Date.now(), brush);
        pen.current = { stroke };
        setDrawing(strokeOf("drawing", now.pageId, stroke.drawn));
        return true;
      }
      if (!current) return true;
      if ("erasing" in current) {
        const at = phase === "cancel" ? [] : points;
        for (const point of at) now.erase({ phase: "move", at: point, zoom });
        const end = at.at(-1) ?? current.erasing;
        if (phase === "move") {
          pen.current = { erasing: end };
          return true;
        }
        pen.current = null;
        now.erase({ phase: "end", at: end, zoom });
        return true;
      }
      if (phase === "move") {
        current.stroke.add(points);
        setDrawing(strokeOf("drawing", now.pageId, current.stroke.drawn));
        return true;
      }
      pen.current = null;
      setDrawing(null);
      if (phase === "up") {
        const drawn = current.stroke.drawn;
        const ids = now.add(drawn);
        const stroke = strokeOf(`lifted ${ids[0] ?? ""}`, now.pageId, drawn);
        setLifted((before) => [
          ...before,
          { ids, stroke, liftedAt: performance.now(), shownAt: null },
        ]);
      }
      return true;
    };
    return listen(hear);
  }, [listen]);

  useEffect(() => {
    if (!lifted.some(({ shownAt }) => shownAt === null)) return;
    const shown = new Set(strokes.map(({ id }) => id));
    for (const page of inkFrom) for (const { id } of page.strokes) shown.add(id);
    const now = performance.now();
    const showing = (each: Lifted) =>
      each.shownAt === null && each.ids.every((id) => shown.has(id));
    if (!lifted.some(showing)) return;
    setLifted((before) => before.map((each) => (showing(each) ? { ...each, shownAt: now } : each)));
  }, [lifted, strokes, inkFrom]);

  useEffect(() => {
    if (lifted.length === 0) return;
    const until = ({ liftedAt, shownAt }: Lifted) =>
      shownAt === null ? liftedAt + shownWithin : shownAt + drawnAgainWithin;
    const next = Math.min(...lifted.map(until));
    const timer = setTimeout(
      () => {
        const now = performance.now();
        setLifted((before) => before.filter((each) => until(each) > now));
      },
      Math.max(0, next - performance.now()),
    );
    return () => clearTimeout(timer);
  }, [lifted]);

  const camera = sheet?.camera;
  const shows = writes && seen;
  const live = lifted.map(({ stroke }) => stroke);
  if (drawing) live.push(drawing);
  return (
    <View style={styles.over}>
      {shows && camera && camera.scale > 0 ? (
        <Canvas style={styles.untouched}>
          <Group
            transform={[
              { translateX: camera.x },
              { translateY: camera.y },
              { scale: camera.scale },
            ]}
          >
            <InkDrawing skia={Skia} strokes={live} />
          </Group>
        </Canvas>
      ) : null}
      {shows && !covered ? (
        <View style={styles.foot}>
          <InkPalette />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  over: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0, pointerEvents: "box-none" },
  untouched: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0, pointerEvents: "none" },
  foot: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: spacing.large,
    alignItems: "center",
    pointerEvents: "box-none",
  },
});
