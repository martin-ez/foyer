/** An event of a trace that Chrome recorded, as `Browser.stopTracing` returns them. */
export type TraceEvent = {
  name: string;
  cat?: string;
  ph: string;
  ts: number;
  dur?: number;
  pid: number;
  tid: number;
  id?: string;
  id2?: { local?: string; global?: string };
  args?: Record<string, unknown>;
};

/** The kinds of work the page's main thread does. */
export type Work = "script" | "style" | "layout" | "paint" | "gc";

/** How one move went, on the screen and on the page's main thread, in milliseconds. */
export type Motion = {
  /** From the touch to the first frame shown after it. */
  response: number;
  /** From the touch to the last change on the page. */
  duration: number;
  /** The frames shown while it moved, and those dropped. */
  shown: number;
  dropped: number;
  /** The longest time between two frames shown while it moved, unless it paused with nothing to
   *  draw: the worst stutter. */
  longestGap: number;
  /** The main thread's longest task while it moved, and the time it spent on each kind of work. */
  longestTask: number;
  work: Record<Work, number>;
};

const workOf: Record<string, Work> = {
  FunctionCall: "script",
  EvaluateScript: "script",
  TimerFire: "script",
  FireAnimationFrame: "script",
  EventDispatch: "script",
  RunMicrotasks: "script",
  "v8.callFunction": "script",
  UpdateLayoutTree: "style",
  RecalculateStyles: "style",
  ParseAuthorStyleSheet: "style",
  Layout: "layout",
  PrePaint: "paint",
  Paint: "paint",
  Layerize: "paint",
  PaintImage: "paint",
  Commit: "paint",
  MinorGC: "gc",
  MajorGC: "gc",
  "BlinkGC.AtomicPhase": "gc",
};

const shownStates = new Set(["STATE_PRESENTED_ALL", "STATE_PRESENTED_PARTIAL"]);
const lastFrameAfter = 200_000;

/** The moves a trace holds, one for each `performance.measure` whose name starts with `prefix`,
 *  measured from the touch to the last change on the page, in the order they were made. */
export function motionsIn(events: readonly TraceEvent[], prefix: string): Motion[] {
  const windows = windowsIn(events, prefix);
  const [first] = windows;
  if (!first) return [];
  const { pid, tid } = first;
  const frames = framesOf(events, pid);
  const tasks = events.filter(
    (e) => e.pid === pid && e.tid === tid && e.ph === "X" && e.name === "RunTask" && e.dur,
  );
  const inside = events.filter(
    (e) => e.pid === pid && e.tid === tid && e.ph === "X" && e.dur && workOf[e.name],
  );
  return windows.map(({ start, end }) => {
    const after = frames.filter((frame) => frame.at > start);
    const lastFrame = after.find((frame) => frame.state === "shown" && frame.at > end);
    const until = lastFrame && lastFrame.at - end < lastFrameAfter ? lastFrame.at : end;
    const during = after.filter((frame) => frame.at <= until);
    const shown = during.filter((frame) => frame.state === "shown").map((frame) => frame.at);
    const gaps = stutters(during);
    const busy = tasks.filter((task) => task.ts < until && task.ts + (task.dur ?? 0) > start);
    return {
      response: ms((shown[0] ?? until) - start),
      duration: ms(end - start),
      shown: shown.length,
      dropped: during.filter((frame) => frame.state === "dropped").length,
      longestGap: ms(Math.max(0, ...gaps)),
      longestTask: ms(Math.max(0, ...busy.map((task) => task.dur ?? 0))),
      work: workBetween(inside, start, until),
    };
  });
}

function windowsIn(events: readonly TraceEvent[], prefix: string) {
  const user = events.filter((e) => e.cat === "blink.user_timing" && e.name.startsWith(prefix));
  return slicesOf(user)
    .map(({ begin, end }) => ({ pid: begin.pid, tid: begin.tid, start: begin.ts, end }))
    .sort((a, b) => a.start - b.start);
}

function framesOf(events: readonly TraceEvent[], pid: number): Frame[] {
  const reports = events.filter((e) => e.name === "PipelineReporter" && e.pid === pid);
  return slicesOf(reports)
    .flatMap(({ begin, end }) => {
      const { state = "" } = (begin.args?.frame_reporter ?? {}) as { state?: string };
      return [{ at: end, state: stateOf(state) }];
    })
    .sort((a, b) => a.at - b.at);
}

type Frame = { at: number; state: "shown" | "dropped" | "idle" };

function stateOf(state: string): Frame["state"] {
  if (state === "STATE_NO_UPDATE_DESIRED") return "idle";
  return shownStates.has(state) ? "shown" : "dropped";
}

function stutters(frames: readonly Frame[]): number[] {
  const gaps: number[] = [];
  let last: number | null = null;
  for (const frame of frames) {
    if (frame.state === "idle") last = null;
    else if (frame.state === "shown") {
      if (last !== null) gaps.push(frame.at - last);
      last = frame.at;
    }
  }
  return gaps;
}

function slicesOf(events: readonly TraceEvent[]) {
  const open = new Map<string, TraceEvent[]>();
  const slices: { begin: TraceEvent; end: number }[] = [];
  for (const e of [...events].sort((a, b) => a.ts - b.ts)) {
    const key = `${e.name}:${idOf(e)}`;
    if (e.ph === "X") slices.push({ begin: e, end: e.ts + (e.dur ?? 0) });
    else if (e.ph === "b") open.set(key, [...(open.get(key) ?? []), e]);
    else if (e.ph === "e") {
      const [begin, ...rest] = open.get(key) ?? [];
      if (begin) slices.push({ begin, end: e.ts });
      open.set(key, rest);
    }
  }
  return slices;
}

function workBetween(
  events: readonly TraceEvent[],
  start: number,
  end: number,
): Record<Work, number> {
  const work: Record<Work, number> = { script: 0, style: 0, layout: 0, paint: 0, gc: 0 };
  const covered: Partial<Record<Work, number>> = {};
  const sorted = events
    .filter((e) => e.ts < end && e.ts + (e.dur ?? 0) > start)
    .sort((a, b) => a.ts - b.ts);
  for (const e of sorted) {
    const kind = workOf[e.name];
    if (!kind) continue;
    const from = Math.max(e.ts, start, covered[kind] ?? 0);
    const to = Math.min(e.ts + (e.dur ?? 0), end);
    if (to <= from) continue;
    work[kind] += to - from;
    covered[kind] = to;
  }
  return {
    script: ms(work.script),
    style: ms(work.style),
    layout: ms(work.layout),
    paint: ms(work.paint),
    gc: ms(work.gc),
  };
}

function idOf(e: TraceEvent): string {
  return `${e.pid}:${e.id ?? e.id2?.local ?? e.id2?.global ?? ""}`;
}

function ms(microseconds: number): number {
  return Math.round(microseconds / 100) / 10;
}

/** The worst gap of a move made several times: the median of each time's, the higher of the middle
 *  two when it was made an even number of times, or 0 when it wasn't made. */
export function worstGapOf(motions: readonly Motion[]): number {
  const gaps = motions.map((motion) => motion.longestGap).sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)] ?? 0;
}
