import type { PaintValue } from "@foyer/shared";
import { coloursIn } from "./colours";
import type { Painting } from "./composition";
import { curveAt } from "./curve";
import { averageOver, channelsOf } from "./hues";
import { moveOnce } from "./motion";
import { track } from "./moved-look";
import { Painter } from "./painter";
import { PictureShelf } from "./picture-shelf";
import { movesAreInstant } from "./reduced-motion";
import { type PaintingTime, Sharpness } from "./sharpness";
import { holdMoving } from "./stillness";
import { edges, paces, watercolour } from "./tokens";
import { whenUntouched } from "./untouched";

/** What a canvas shows: a painting, mixed one way, as large as the view around the canvas, or only
 *  the top `only` points of it. */
export type Hung = { painting: Painting; mix: PaintValue; only?: number | undefined };

type Size = { width: number; height: number; density: number };

type Wanted = Hung & Size;

type Soaking = { since: number; before: HTMLCanvasElement | null; still: () => void };

type PartOfCanvas = { canvas: HTMLCanvasElement; top: number; width: number; height: number };

type Work = (painter: Painter | null) => void;

const { band, under } = watercolour;
const mostBytesKept = 24 * 1024 * 1024;
const mostTopsKnown = 200;
const mostDense = 3;
const mostTries = 4;
const mostMilliseconds = {
  whileMoving: { page: 10, gpu: 33 },
  otherwise: { page: 40, gpu: 120 },
};
const nowhere: Size = { width: 0, height: 0, density: 1 };
const appearing = { opacity: track(0, 1) };

const sharpness = new Sharpness();
const shelf = new PictureShelf<HTMLCanvasElement>(mostBytesKept);
const hung = new Map<HTMLCanvasElement, Wanted>();
const painted = new Map<HTMLCanvasElement, string>();
const asked = new Set<HTMLCanvasElement>();
const shares = new Map<HTMLCanvasElement, number>();
const toPrepare = new Map<string, Wanted>();
const soaking = new Map<HTMLCanvasElement, Soaking>();
const tops = new Map<string, string | null>();
const topFollowers = new Set<() => void>();
const waiting = new Set<Work>();

let painter: Painter | null = null;
let tries = 0;
let isStarting = false;
let isFirstPainting = true;
let isNextFrame = false;
let dropOnceStill = () => {};
let onEasel = "";
let lastBand: Size | null = null;
let sizes: ResizeObserver | null = null;
let drawGrain: (() => void) | null = null;

/** Shows a painting on `canvas`, in the frame it's new in. One that's only mixed another way
 *  follows on the next frame, and one that's shuffled, or that `soaks` from now on, soaks in, as
 *  soon as a view that fades in begins to show. */
export function hang(canvas: HTMLCanvasElement, what: Hung, soaks = false): void {
  const before = hung.get(canvas);
  const wanted = { ...nowhere, ...before, only: undefined, ...what };
  hung.set(canvas, wanted);
  if (!before) {
    if (topFollowers.size > 0) findTop(what);
    if (canvas.parentElement) followSizes().observe(canvas.parentElement);
    return;
  }
  if (placeOf(before) !== placeOf(wanted)) {
    showNow(canvas, wanted);
    return;
  }
  const isShuffled = before.mix.shuffle !== wanted.mix.shuffle;
  if ((isShuffled || soaks) && !movesAreInstant()) {
    if (isSeen(canvas)) soak(canvas, isShuffled);
    else if (soaks) soakOnceSeen(canvas, performance.now() + paces.richer.duration);
  }
  if (soaking.has(canvas) || keyOf(before) !== keyOf(wanted)) ask(canvas);
}

/** Takes the painting on `canvas` down, and keeps it for a while in case it's hung again. */
export function takeDown(canvas: HTMLCanvasElement): void {
  if (canvas.parentElement) sizes?.unobserve(canvas.parentElement);
  const key = keyToKeep(canvas);
  hung.delete(canvas);
  forget(canvas);
  if (!key) return;
  shelf.keep(key, canvas);
  queueMicrotask(() => {
    if (!canvas.isConnected) canvas.remove();
  });
}

/** Paints the band of a place before it's shown, when there's room to keep it, after whatever is
 *  shown already. */
export function prepareBand(painting: Painting, mix: PaintValue): void {
  if (topFollowers.size > 0) findTop({ painting, mix });
  if (!lastBand) return;
  for (const [key, other] of toPrepare) if (other.mix !== mix) toPrepare.delete(key);
  const wanted = { painting, mix, ...lastBand };
  toPrepare.set(keyOf(wanted), wanted);
  whenReady(finishSome);
}

/** The colour a band has where a phone keeps the screen for its status bar, or null until it's
 *  known. */
export function topOf(painting: Painting, mix: PaintValue): string | null {
  return tops.get(topKeyOf({ painting, mix })) ?? null;
}

/** Calls `changed` as the colour at the top of a band is known, until what it gives is called. Those
 *  colours are only found while someone follows them. */
export function followTops(changed: () => void): () => void {
  topFollowers.add(changed);
  for (const wanted of hung.values()) findTop(wanted);
  return () => topFollowers.delete(changed);
}

/** Draws the grain of the paper as sharp as the screen, once nothing moves, and gives it to `done`
 *  as a picture 256 points each way that repeats, again whenever the screen's sharpness changes. A
 *  browser that can't use the GPU never does. */
export function followGrain(isDark: boolean, done: (picture: Blob) => void): () => void {
  let drop = () => {};
  const draw = () => {
    drop();
    drop = whenUntouched(() =>
      whenReady((ready) => {
        if (!ready || drawGrain !== draw) return;
        const side = ready.drawGrain(isDark, density());
        onEasel = "";
        const tile = document.createElement("canvas");
        const { canvas } = ready;
        const part = { canvas, top: canvas.height - side, width: side, height: side };
        copy(part, tile, { ...part, density: 1 });
        tile.toBlob((picture) => {
          if (picture && drawGrain === draw) done(picture);
        });
      }),
    );
  };
  drawGrain = draw;
  draw();
  return () => {
    drop();
    if (drawGrain === draw) drawGrain = null;
  };
}

function followSizes(): ResizeObserver {
  if (sizes) return sizes;
  followDensity();
  sizes = new ResizeObserver((entries) => {
    for (const { target, contentRect } of entries) showAt(target, contentRect);
  });
  return sizes;
}

function followDensity(): void {
  const same = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
  const changed = () => {
    followDensity();
    for (const { parentElement: view } of hung.keys()) {
      if (view) showAt(view, { width: view.clientWidth, height: view.clientHeight });
    }
    drawGrain?.();
  };
  same.addEventListener("change", changed, { once: true });
}

function showAt(view: Element, points: { width: number; height: number }): void {
  const canvas = view.querySelector("canvas");
  const before = canvas && hung.get(canvas);
  if (!before) return;
  const pixels = density();
  const width = Math.ceil(points.width * pixels);
  const wanted = {
    ...before,
    width,
    height: Math.ceil(points.height * pixels),
    density: pixels,
  };
  if (placeOf(before) === placeOf(wanted)) return;
  keepForSizeItHas(canvas);
  hung.set(canvas, wanted);
  showNow(canvas, wanted);
}

function keepForSizeItHas(canvas: HTMLCanvasElement): void {
  const key = keyToKeep(canvas);
  if (!key) return;
  const kept = shelf.look(key);
  if (!kept || kept.width < canvas.width) shelf.keep(key, copyOf(canvas));
}

function keyToKeep(canvas: HTMLCanvasElement): string | undefined {
  const isWhole = hung.get(canvas)?.only === undefined;
  return isWhole && !isUnsharp(canvas) ? painted.get(canvas) : undefined;
}

function density(): number {
  return Math.min(mostDense, window.devicePixelRatio || 1);
}

function showNow(canvas: HTMLCanvasElement, wanted: Wanted): void {
  forget(canvas);
  const { width, height, density } = wanted;
  if (width === 0 || height === 0) return;
  if (!wanted.painting.dab && !wanted.painting.look) lastBand = { width, height, density };
  const key = keyOf(wanted);
  const kept = shelf.look(key);
  if (kept) {
    if (kept === canvas) shelf.giveBack(canvas);
    else copy(wholeOf(kept), canvas, wanted);
    painted.set(canvas, key);
    shares.set(canvas, kept.width / width);
    if (isUnsharp(canvas)) finishOnceStill();
    return;
  }
  const waits = !painter?.isReady;
  whenReady((ready) => {
    if (hung.get(canvas) !== wanted) return;
    put(canvas, wanted, ready, mostMilliseconds.whileMoving);
    if (waits && isSeen(canvas)) moveOnce(canvas, paces.fade, appearing);
  });
}

function forget(canvas: HTMLCanvasElement): void {
  painted.delete(canvas);
  asked.delete(canvas);
  shares.delete(canvas);
  stopSoaking(canvas);
}

function put(
  canvas: HTMLCanvasElement,
  wanted: Wanted,
  ready: Painter | null,
  most: PaintingTime,
): void {
  asked.delete(canvas);
  if (ready) shares.set(canvas, paintTo(canvas, wanted, ready, most));
  else washPlainly(canvas, wanted);
  painted.set(canvas, keyOf(wanted));
  if (isUnsharp(canvas)) finishOnceStill();
}

function isUnsharp(canvas: HTMLCanvasElement): boolean {
  const wanted = hung.get(canvas);
  const share = shares.get(canvas);
  return !!wanted && !!share && share < sharpnessOf(wanted, mostMilliseconds.otherwise);
}

function ask(canvas: HTMLCanvasElement): void {
  const wanted = hung.get(canvas);
  if (!wanted?.width || !wanted.height) return;
  asked.add(canvas);
  goOn();
}

function goOn(): void {
  for (const canvas of [...soaking.keys()]) if (!isSeen(canvas)) stopSoaking(canvas);
  if (asked.size > 0) finishOnceStill();
  if (isNextFrame || ![...asked].some(isSeen)) return;
  isNextFrame = true;
  requestAnimationFrame((now) =>
    whenReady((ready) => {
      isNextFrame = false;
      paintFrame(now, ready);
      goOn();
    }),
  );
}

function finishOnceStill(): void {
  dropOnceStill();
  dropOnceStill = whenUntouched(() => whenReady(finishSome));
}

function finishSome(ready: Painter | null): void {
  if (topFollowers.size > 0) for (const wanted of hung.values()) findTop(wanted);
  const unfinished = () => [...new Set([...asked, ...[...hung.keys()].filter(isUnsharp)])];
  const [next] = toPrepare;
  if (unfinished().length > 0) paintFirstAndAlike(unfinished(), ready, mostMilliseconds.otherwise);
  else if (next) prepare(...next, ready);
  if (unfinished().length + toPrepare.size > 0) finishOnceStill();
}

function prepare(key: string, wanted: Wanted, ready: Painter | null): void {
  toPrepare.delete(key);
  if (!ready || shelf.has(key) || !shelf.hasRoomFor(wanted)) return;
  const canvas = document.createElement("canvas");
  paintTo(canvas, wanted, ready, mostMilliseconds.whileMoving);
  shelf.keep(key, canvas);
}

function paintFrame(now: number, ready: Painter | null): void {
  const seen = [...asked].filter(isSeen);
  for (const canvas of seen) {
    const soaks = soaking.get(canvas);
    const wanted = hung.get(canvas);
    if (soaks && wanted && ready) soakFurther(canvas, wanted, soaks, now, ready);
    else stopSoaking(canvas);
  }
  const others = seen.filter((canvas) => !soaking.has(canvas) && asked.has(canvas));
  paintFirstAndAlike(others, ready, mostMilliseconds.whileMoving);
}

function paintFirstAndAlike(
  canvases: readonly HTMLCanvasElement[],
  ready: Painter | null,
  most: PaintingTime,
): void {
  let only: string | null = null;
  for (const canvas of canvases) {
    const wanted = hung.get(canvas);
    if (!wanted) continue;
    only ??= keyOf(wanted);
    if (only === keyOf(wanted)) put(canvas, wanted, ready, most);
  }
}

function soak(canvas: HTMLCanvasElement, overBefore: boolean): void {
  stopSoaking(canvas);
  const before = overBefore && canvas.width > 0 ? copyOf(canvas) : null;
  const still = holdMoving();
  setTimeout(still, paces.soak.duration);
  soaking.set(canvas, { since: performance.now(), before, still });
}

function soakOnceSeen(canvas: HTMLCanvasElement, until: number): void {
  requestAnimationFrame((now) => {
    if (!hung.has(canvas)) return;
    if (isSeen(canvas)) {
      soak(canvas, false);
      ask(canvas);
    } else if (now < until) {
      soakOnceSeen(canvas, until);
    }
  });
}

function soakFurther(
  canvas: HTMLCanvasElement,
  wanted: Wanted,
  { since, before }: Soaking,
  now: number,
  ready: Painter,
): void {
  const { duration, curve } = paces.soak;
  const share = Math.max(0, now - since) / duration;
  if (share >= 1) {
    stopSoaking(canvas);
    put(canvas, wanted, ready, mostMilliseconds.whileMoving);
    return;
  }
  const soaked = curveAt(curve, share);
  painted.delete(canvas);
  paintTo(canvas, wanted, ready, mostMilliseconds.whileMoving, soaked, before);
}

function stopSoaking(canvas: HTMLCanvasElement): void {
  const soaks = soaking.get(canvas);
  soaking.delete(canvas);
  soaks?.still();
  if (soaks?.before) soaks.before.width = 0;
}

function sharpnessOf({ width, height }: Size, most: PaintingTime): number {
  return sharpness.within(most, width * height);
}

function paintTo(
  canvas: HTMLCanvasElement,
  wanted: Wanted,
  ready: Painter,
  most: PaintingTime,
  soaked = 1,
  below: HTMLCanvasElement | null = null,
): number {
  const share = sharpnessOf(wanted, most);
  const key = `${keyOf(wanted)}${soaked} ${share}`;
  const isNew = key !== onEasel;
  const isFirst = isFirstPainting;
  const since = performance.now();
  const width = Math.ceil(wanted.width * share);
  const height = Math.ceil(wanted.height * share);
  if (isNew) {
    const { painting, mix } = wanted;
    const size = { width, height, density: wanted.density * share };
    if (share < 1) ready.shrinkTo(width, height);
    ready.paint(painting, mix, size, soaked);
    onEasel = key;
    isFirstPainting = false;
    queueMicrotask(() => {
      onEasel = "";
    });
  }
  const part = { canvas: ready.canvas, top: ready.canvas.height - height, width, height };
  copy(part, canvas, wanted, below, 1 - 2 * soaked);
  if (!isNew) return share;
  const took = performance.now() - since;
  ready.drawn().then((further) => {
    if (isFirst) return;
    sharpness.learn(width * height, { page: took, gpu: further });
    if ([...hung.keys()].some(isUnsharp)) finishOnceStill();
  });
  return share;
}

function wholeOf(canvas: HTMLCanvasElement): PartOfCanvas {
  return { canvas, top: 0, width: canvas.width, height: canvas.height };
}

function copyOf(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const copied = document.createElement("canvas");
  copy(wholeOf(canvas), copied, { ...wholeOf(canvas), density: 1 });
  return copied;
}

function copy(
  { canvas, top, width, height }: PartOfCanvas,
  to: HTMLCanvasElement,
  shown: Size & { only?: number | undefined },
  below: HTMLCanvasElement | null = null,
  showsBelow = 0,
): void {
  const share = Math.min(
    1,
    ((shown.only ?? Number.POSITIVE_INFINITY) * shown.density) / shown.height,
  );
  const tall = Math.ceil(height * share);
  to.width = width;
  to.height = tall;
  to.style.width = `${shown.width / shown.density}px`;
  to.style.height = `${(tall / height) * (shown.height / shown.density)}px`;
  const context = to.getContext("2d");
  if (!context) return;
  if (below && showsBelow > 0) {
    context.globalAlpha = showsBelow;
    context.drawImage(below, 0, 0, width, tall);
    context.globalAlpha = 1;
  }
  context.drawImage(canvas, 0, top, width, tall, 0, 0, width, tall);
}

function washPlainly(canvas: HTMLCanvasElement, { painting, mix, width, height }: Wanted): void {
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return;
  const channels = channelsOf(painting.colour).map((each) => Math.round(each * 255));
  const shows = plainStrengthOf(painting, mix);
  const wash = painting.dab
    ? context.createRadialGradient(0, 0, 0, 0, 0, height * 0.9)
    : context.createLinearGradient(0, 0, 0, height * 0.9);
  for (const share of [0, 0.5, 1]) {
    wash.addColorStop(share, `rgba(${channels.join(", ")}, ${shows * (1 - share)})`);
  }
  context.fillStyle = wash;
  context.fillRect(0, 0, width, height);
}

function plainStrengthOf({ dab }: Painting, { strength }: PaintValue): number {
  return (0.1 + 0.4 * strength) * (dab?.boost ?? 1);
}

function findTop({ painting, mix }: Pick<Wanted, "painting" | "mix">): void {
  const key = topKeyOf({ painting, mix });
  if (painting.dab || painting.look || tops.has(key)) return;
  tops.set(key, null);
  const [oldest] = tops.keys();
  if (oldest && tops.size > mostTopsKnown) tops.delete(oldest);
  const known = (row: Uint8Array) => {
    tops.set(key, averageOver(coloursIn(painting.dark).paper, row));
    for (const follower of [...topFollowers]) follower();
  };
  whenReady((ready) => {
    if (!ready) {
      const shows = 255 * plainStrengthOf(painting, mix);
      return known(Uint8Array.from([...channelsOf(painting.colour), 1], (each) => each * shows));
    }
    onEasel = "";
    const share = (under - edges.top) / band.height;
    ready.rowOf(painting, mix, share, density()).then((row) => {
      if (ready.isLost) tops.delete(key);
      else known(row);
    });
  });
}

function whenReady(work: Work): void {
  if (painter?.isLost) painter = null;
  if (tries > mostTries || painter?.isReady) {
    work(painter);
    return;
  }
  waiting.add(work);
  if (isStarting) return;
  isStarting = true;
  requestAnimationFrame(() => setTimeout(start));
}

function start(): void {
  tries += 1;
  try {
    painter = new Painter();
    isFirstPainting = true;
    painter.canvas.addEventListener("webglcontextlost", paintAgain);
  } catch {
    tries = mostTries + 1;
  }
  finishStarting();
}

function finishStarting(): void {
  if (painter && !painter.isReady) {
    setTimeout(finishStarting, 8);
    return;
  }
  isStarting = false;
  try {
    painter?.check();
  } catch (error) {
    console.error(error);
    painter = null;
    tries = mostTries + 1;
  }
  const works = [...waiting];
  waiting.clear();
  for (const work of works) work(painter);
}

function paintAgain(): void {
  painter = null;
  for (const canvas of hung.keys()) ask(canvas);
}

function isSeen(canvas: HTMLCanvasElement): boolean {
  const looks = { opacityProperty: true, visibilityProperty: true };
  if (canvas.checkVisibility?.(looks) === false) return false;
  const { left, right, top, bottom } = canvas.getBoundingClientRect();
  return right > 0 && bottom > 0 && left < window.innerWidth && top < window.innerHeight;
}

function placeOf({ painting, only, width, height, density }: Wanted): string {
  return JSON.stringify([painting, only, width, height, density]);
}

function keyOf({ painting, mix, width, height, density }: Wanted): string {
  return JSON.stringify([painting, mix, width, height, density]);
}

function topKeyOf({ painting, mix }: Pick<Wanted, "painting" | "mix">): string {
  return JSON.stringify([painting, mix]);
}
