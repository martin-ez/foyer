import { flickCarriesMs, restAfterLetGo } from "../design/letting-go";
import { letGoPoints, pageZoom } from "../design/tokens";

/** The kinds of paper that zoom in steps, each of which a device keeps the step of. */
export type ZoomedPaper = "notebook" | "day" | "week";

/** The steps a page that takes ink comes to rest at as two fingers zoom it: fitted in its place,
 *  beside a list on a wide screen or over a phone's list; across the view's width, on a wide
 *  screen; and edge to edge, taking the whole screen. Spread further, it zooms freely. */
export type ZoomStep = "fitted" | "across" | "edge";

/** How wide a page is on the screen at each of its steps: fitted, across the width where the
 *  screen has that step, and edge to edge. */
export type StepWidths = { fitted: number; across?: number; edge: number };

/** How close, in points on the screen, a page's width must come to a step's to count as at it. */
export const stepSlop = 0.5;

function stepsOf(widths: StepWidths): readonly (readonly [ZoomStep, number])[] {
  const steps: (readonly [ZoomStep, number])[] = [["fitted", widths.fitted]];
  if (widths.across !== undefined) steps.push(["across", widths.across]);
  steps.push(["edge", Math.max(widths.edge, widths.across ?? widths.fitted)]);
  return steps;
}

/** How wide a page is at `step`, or at the step below it where its screen doesn't have it. */
export function widthAt(widths: StepWidths, step: ZoomStep): number {
  if (step === "edge") return Math.max(widths.edge, widths.across ?? widths.fitted);
  if (step === "across") return widths.across ?? widths.fitted;
  return widths.fitted;
}

/** The widest a page zooms to: `pageZoom.closest` times its width edge to edge. */
export function closestWidth(widths: StepWidths): number {
  return widthAt(widths, "edge") * pageZoom.closest;
}

/** Where a page let go of at `width` comes to rest, having started from the step `from`, as it
 *  zooms on at `speed` points of width a millisecond: below edge to edge, at a step, the next one
 *  once it's past that step's let-go point or flicked, as a paper pulled is, or else back at
 *  `from`; let go closer than edge to edge, where it zooms freely, it stays where it's left unless
 *  its speed brings it to rest within `pageZoom.settlesWithin` of edge to edge, where it settles. */
export function restAfterZoom(
  widths: StepWidths,
  from: ZoomStep,
  width: number,
  speed = 0,
): { step: ZoomStep; width: number | null } {
  const steps = stepsOf(widths);
  const edge = widthAt(widths, "edge");
  if (width > edge + stepSlop) {
    const comesTo = width + speed * flickCarriesMs;
    if (comesTo > edge * (1 + pageZoom.settlesWithin)) return { step: "edge", width };
    return { step: "edge", width: null };
  }
  const rest = restAfterLetGo(
    steps.map(([, at]) => at),
    widthAt(widths, from),
    width,
    speed,
    letGoPoints.pull,
  );
  const step = steps.find(([, at]) => at === rest)?.[0] ?? "fitted";
  return { step, width: null };
}

/** Where a page `width` wide goes a step closer, as ⌘+ takes it: to the next wider step, or edge
 *  to edge from there or closer. */
export function stepOnFrom(widths: StepWidths, width: number): ZoomStep {
  return stepsOf(widths).find(([, at]) => at > width + stepSlop)?.[0] ?? "edge";
}

/** How far a page `width` wide has spread from one step to the next: `toAcross` from fitted to
 *  across the width, and `toEdge` from there to edge to edge, each from 0 to 1. On a screen
 *  without across, it's all `toEdge`. */
export function spreadOf(widths: StepWidths, width: number): { toAcross: number; toEdge: number } {
  const share = (from: number, to: number) => {
    if (!(to - from > stepSlop)) return width > from + stepSlop ? 1 : 0;
    return Math.min(1, Math.max(0, (width - from) / (to - from)));
  };
  const across = widthAt(widths, "across");
  return {
    toAcross: widths.across === undefined ? 1 : share(widths.fitted, across),
    toEdge: share(across, widthAt(widths, "edge")),
  };
}

function stepAt(widths: StepWidths, width: number): ZoomStep | null {
  if (width >= widthAt(widths, "edge") - stepSlop) return "edge";
  return stepsOf(widths).find(([, at]) => Math.abs(at - width) <= stepSlop)?.[0] ?? null;
}

function stepBeforeEdge(widths: StepWidths): ZoomStep {
  return widths.across === undefined ? "fitted" : "across";
}

/** Where a finger's double tap takes a page `width` wide: back to the step it lay at before edge
 *  to edge, `before`, from edge to edge or beyond, or else edge to edge. */
export function doubleTapped(widths: StepWidths, width: number, before: ZoomStep): ZoomStep {
  if (stepAt(widths, width) !== "edge") return "edge";
  if (before === "edge") return stepBeforeEdge(widths);
  return before === "across" && widths.across === undefined ? "fitted" : before;
}

/** The step a page `width` wide steps back to: the widest step narrower than it, edge to edge
 *  from closer than that, or fitted where none is. */
export function stepBackFrom(widths: StepWidths, width: number): ZoomStep {
  const narrower = stepsOf(widths).filter(([, at]) => at < width - stepSlop);
  return narrower[narrower.length - 1]?.[0] ?? "fitted";
}

/** The step a page opens at, from what the device kept, `kept`: fitted when it kept nothing it
 *  knows. A screen without across lays a page kept across as it's fitted. */
export function keptStep(kept: string | null): ZoomStep {
  return kept === "edge" || kept === "across" ? kept : "fitted";
}
