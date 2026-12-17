import type { Input, Stroke, Tool } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { useRef } from "react";
import type { Point } from "../page/sheet-camera";
import { useWriting } from "../page/writing";
import type { HouseholdSync } from "../sync/household-sync";
import { eraserReach, strokesCrossedOn } from "./eraser";
import { type ShownInk, writtenOn } from "./ink-from";
import { samplesInPieces } from "./stroke-pieces";

/** A stroke a pen drew on a page, in the page's points, as it lifted: when it touched down, in
 *  milliseconds since 1970, and its samples, with force, altitude and azimuth empty when the pen
 *  can't tell them. */
export type DrawnStroke = {
  drawnAt: number;
  input: Input;
  tool: Tool;
  colour: number;
  size: number;
  x: readonly number[];
  y: readonly number[];
  time: readonly number[];
  force: readonly number[];
  altitude: readonly number[];
  azimuth: readonly number[];
};

/** Where the eraser is as it touches down, moves and lifts, in the page's points, and how many
 *  screen points one page point takes. */
export type EraserAt = { phase: "start" | "move" | "end"; at: Point; zoom: number };

/** Writes and erases a page's ink: `add` puts a stroke on the page, or on another page it shows in
 *  a box, `inkFrom`, that the stroke lies wholly within, and `erase` erases the strokes the eraser
 *  passes over, of either, hiding them with `onErasing` until it lifts. */
export function useInkWriting({
  pageId,
  strokes,
  inkFrom,
  sync,
  onErasing,
}: {
  pageId: string;
  strokes: readonly Stroke[];
  inkFrom: readonly ShownInk[];
  sync: HouseholdSync;
  onErasing: (strokeIds: ReadonlySet<string>) => void;
}): { add: (drawn: DrawnStroke) => string[]; erase: (eraser: EraserAt) => void } {
  const writing = useWriting();
  const pass = useRef<{ erased: Set<string>; at: Point } | null>(null);

  const add = (drawn: DrawnStroke): string[] => {
    const last = drawn.x.length - 1;
    const x = drawn.x[last];
    const y = drawn.y[last];
    writing?.wrote(x !== undefined && y !== undefined ? { x, y } : undefined);
    const written = writtenOn(pageId, inkFrom, drawn);
    return samplesInPieces(written.samples).map((samples) =>
      sync.addStroke(written.pageId, {
        drawnAt: drawn.drawnAt,
        input: drawn.input,
        tool: drawn.tool,
        colour: drawn.colour,
        size: drawn.size,
        samples,
      }),
    );
  };

  const erase = ({ phase, at, zoom }: EraserAt) => {
    writing?.wrote();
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

  return { add, erase };
}
