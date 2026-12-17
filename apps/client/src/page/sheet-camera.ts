import type { PageSize } from "@foyer/shared";
import { pageZoom, spacing } from "../design/tokens";

/** A width and a height, in screen points. */
export type Size = { width: number; height: number };

/** The desk a page lies on: its size, in screen points, and how the page opens on it. */
export type Desk = Size & {
  /** The room left at the page's left for what a view prints there, such as a day's hours. */
  aside?: number;
  /** How many of the page's points from its left edge a fit by its width fits across the desk,
   *  such as a day page's left column. */
  across?: number;
  /** How many of the page's points from its top a fit by its height fits down the desk, such as a
   *  week's columns without the band below them. */
  down?: number;
  /** The point across the page that a fit by its width or height opens at the room's edge, such as
   *  a day's column on a week. */
  from?: number;
  /** The desk's margin around the page, `deskMargin` unless it shrinks as the page goes edge to
   *  edge. */
  margin?: number;
  /** How far down the desk what lies over its top reaches, such as a strip, below which the top of
   *  a page larger than the desk stops. */
  covered?: number;
};

/** A point on the screen, in screen points from the sheet's top-left corner. */
export type Point = { x: number; y: number };

/** Where a page lies on the desk: its top-left corner on the screen, and how many screen points one
 *  point of the page takes. */
export type Camera = { x: number; y: number; scale: number };

/** The space left around a page fitted to the desk, in screen points. */
export const deskMargin = spacing.extraLarge;

/** The desk that shows beyond a page's edge once it's larger than the screen, where moving it
 *  stops dead. */
export const deskAtPageEdge = spacing.extraLarge;

/** The most a page can be zoomed in: one point of the page then takes this many screen points. */
export const largestScale = 4;

/** How far a page can be zoomed: from fitting the desk with a margin around it, to `largestScale`. */
export function zoomLimits(view: Desk, page: PageSize): { smallest: number; largest: number } {
  const room = {
    width: view.width - leftMargin(view) - marginOf(view),
    height: view.height - marginOf(view) * 2,
  };
  const fit = Math.max(0, Math.min(room.width / page.width, room.height / page.height));
  return { smallest: fit, largest: Math.max(largestScale, fit) };
}

/** A part of a page, in the page's points from its top-left corner. */
export type PagePart = { x: number; y: number; width: number; height: number };

/** The part of a page a view shows when one point of the page takes `scale` of the view's points,
 *  with the page's point `middle` in the middle of the view. */
export function partShown(view: Size, scale: number, middle: Point): PagePart {
  const width = view.width / scale;
  const height = view.height / scale;
  return { x: middle.x - width / 2, y: middle.y - height / 2, width, height };
}

/** The whole page, as large as fits the desk, in its middle. */
export function fittedCamera(view: Desk, page: PageSize): Camera {
  return keepOnDesk({ x: 0, y: 0, scale: zoomLimits(view, page).smallest }, view, page);
}

/** How a page is fitted to the desk when it opens: whole; as wide as the desk with its top
 *  showing, as when it has the whole width beside no list; or as tall as the desk, and at least as
 *  wide, with its top-left corner showing, as a day's page on a phone. */
export type Fit = "page" | "width" | "height";

/** The zoom a page opens at on the desk, fitted as `fit` says, within its limits. */
export function openingScale(view: Desk, page: PageSize, fit: Fit): number {
  const { smallest, largest } = zoomLimits(view, page);
  if (fit === "page" || !(page.width > 0) || !(page.height > 0)) return smallest;
  const byWidth = (view.width - leftMargin(view) - marginOf(view)) / page.width;
  const down = view.down && view.down > 0 ? view.down : page.height;
  const byHeight = (view.height - marginOf(view) * 2) / down;
  const across = view.across && view.across > 0 ? view.across : null;
  const byPart = across ? (view.width - leftMargin(view)) / across : byWidth;
  const wanted = fit === "width" ? byPart : Math.max(byWidth, byHeight);
  return Math.min(largest, Math.max(smallest, wanted));
}

/** Where a page lies when it opens on the desk: fitted whole in its middle, or by its width or its
 *  height with its top showing, from its left edge or the point across it the desk names. */
export function openingCamera(view: Desk, page: PageSize, fit: Fit): Camera {
  if (fit === "page") return fittedCamera(view, page);
  const scale = openingScale(view, page, fit);
  const x = leftMargin(view) - (view.from ?? 0) * scale;
  return keepOnDesk({ x, y: marginOf(view), scale }, view, page);
}

/** The room the desk leaves beside the page's left edge: how wide it is on the screen, and the
 *  point across the page at its right edge, in the page's points, which is the page's left edge
 *  until the page moves further left, under the room. */
export function roomBeside(camera: Camera, view: Desk): { width: number; at: number } {
  const width = leftMargin(view);
  const at = camera.scale > 0 ? Math.max(0, (width - camera.x) / camera.scale) : 0;
  return { width, at };
}

/** How to move and scale a picture of the desk taken through the camera `from` so that it lies
 *  where the page does through the camera `to`. */
export function snapshotMove(from: Camera, to: Camera): Camera {
  const scale = from.scale > 0 ? to.scale / from.scale : 1;
  return { x: to.x - from.x * scale, y: to.y - from.y * scale, scale };
}

/** Zooms by `factor` around `focus`, which stays over the same point of the page, then moves the
 *  page by `pan`, as two fingers pinching and moving together do. */
export function zoomCamera(
  camera: Camera,
  view: Desk,
  page: PageSize,
  factor: number,
  focus: Point,
  pan: Point = { x: 0, y: 0 },
): Camera {
  if (camera.scale <= 0) return camera;
  const { smallest, largest } = zoomLimits(view, page);
  const scale = Math.min(largest, Math.max(smallest, camera.scale * factor));
  const ratio = scale / camera.scale;
  const x = focus.x - (focus.x - camera.x) * ratio + pan.x;
  const y = focus.y - (focus.y - camera.y) * ratio + pan.y;
  return keepOnDesk({ x, y, scale }, view, page);
}

/** Zooms by `factor` around `focus`, which stays over the same point of the page, then moves the
 *  page by `pan`, as two fingers do, from `smallest` to `largest` screen points a point of the
 *  page, wherever the fingers take it on the desk, as when they take it between papers. */
export function zoomFreely(
  camera: Camera,
  factor: number,
  focus: Point,
  pan: Point,
  smallest: number,
  largest: number,
): Camera {
  if (camera.scale <= 0) return camera;
  const scale = Math.min(largest, Math.max(smallest, camera.scale * factor));
  const ratio = scale / camera.scale;
  return {
    x: focus.x - (focus.x - camera.x) * ratio + pan.x,
    y: focus.y - (focus.y - camera.y) * ratio + pan.y,
    scale,
  };
}

/** How wide a page zoomed in steps can be on the screen, from `smallest`, fitted in its place, to
 *  `largest`, and how far in from its desk's left edge its layout lays it, `left`, while it's
 *  between its steps, so it lies where its column does in every frame. */
export type SpreadWidths = { smallest: number; largest: number; left?: number };

/** Where a page zoomed in steps lies, `width` points wide on the screen: `left` points in from the
 *  desk's left edge where its layout says, or else as far as `camera` puts it within the desk's
 *  margins, with its top where `camera` has it, as far as the page can go. */
export function spreadCamera(
  camera: Camera,
  view: Desk,
  page: PageSize,
  width: number,
  { left }: SpreadWidths,
): Camera {
  if (!(page.width > 0) || !(width > 0)) return camera;
  const placed = keepOnDesk({ ...camera, scale: width / page.width }, view, page);
  return left === undefined ? placed : { ...placed, x: left };
}

/** How close, in points on the screen, a page's width must come to one of its steps' to count as
 *  that width. */
export const spreadSlop = 0.5;

/** Zooms a page that zooms in steps by `factor` around `focus`, then moves it by `pan`, as two
 *  fingers do: from its width fitted in its place, which its layout follows, up to its largest.
 *  Gives where it lies and how wide it is on the screen then. */
export function zoomSpread(
  camera: Camera,
  view: Desk,
  page: PageSize,
  factor: number,
  focus: Point,
  pan: Point,
  widths: SpreadWidths,
): { camera: Camera; width: number } {
  const before = page.width * camera.scale;
  if (!(before > 0)) return { camera, width: before };
  const width = Math.min(widths.largest, Math.max(widths.smallest, before * factor));
  const ratio = width / before;
  const moved = {
    x: focus.x - (focus.x - camera.x) * ratio + pan.x,
    y: focus.y - (focus.y - camera.y) * ratio + pan.y,
    scale: camera.scale,
  };
  return { camera: spreadCamera(moved, view, page, width, widths), width };
}

/** Moves the page by `by`, as far as it can go. */
export function panCamera(camera: Camera, view: Desk, page: PageSize, by: Point): Camera {
  return keepOnDesk({ ...camera, x: camera.x + by.x, y: camera.y + by.y }, view, page);
}

/** Whether the page shows its top, so that moving it down can't move it any further. */
export function atTop(camera: Camera, view: Desk, page: PageSize): boolean {
  return panCamera(camera, view, page, { x: 0, y: 1 }).y - camera.y < 1e-6;
}

/** Whether a page, `scale` times its size, lies within the room the desk has across it, so it can't
 *  move sideways. */
export function fitsAcross(view: Desk, page: PageSize, scale: number): boolean {
  return page.width * scale <= view.width - leftMargin(view) - marginOf(view) + 0.5;
}

/** The point of the page under a point on the screen, in points from the page's top-left corner. */
export function pointOnPage(camera: Camera, at: Point): Point {
  return { x: (at.x - camera.x) / camera.scale, y: (at.y - camera.y) / camera.scale };
}

/** Keeps the page in place when the desk changes size. A page that lies as it opened, by `fit`,
 *  opens again on the new desk, and a zoomed page keeps its zoom, within the new limits. */
export function resizeCamera(
  camera: Camera,
  from: Desk,
  to: Desk,
  page: PageSize,
  fit: Fit = "page",
): Camera {
  const asOpened = Math.abs(camera.scale - openingScale(from, page, fit)) < 1e-9;
  if (asOpened || !(camera.scale > 0)) return openingCamera(to, page, fit);
  const { smallest, largest } = zoomLimits(to, page);
  const scale = Math.min(largest, Math.max(smallest, camera.scale));
  return keepOnDesk({ ...camera, scale }, to, page);
}

/** Which of the page's sides show, where it can't move any further to show more of them: its left
 *  and right edges. */
export function edgesShowing(
  camera: Camera,
  view: Desk,
  page: PageSize,
): { left: boolean; right: boolean } {
  const moves = (by: number) =>
    Math.abs(panCamera(camera, view, page, { x: by, y: 0 }).x - camera.x) > 1e-6;
  return { left: !moves(1), right: !moves(-1) };
}

/** Whether the page is larger than the desk it lies on, across or down. */
export function largerThanDesk(camera: Camera, view: Size, page: PageSize): boolean {
  return (
    page.width * camera.scale > view.width + spreadSlop ||
    page.height * camera.scale > view.height + spreadSlop
  );
}

/** The part of the page the desk shows, in the page's points, which can reach past its edges. */
export function shownPart(camera: Camera, view: Size): PagePart {
  if (!(camera.scale > 0)) return { x: 0, y: 0, width: 0, height: 0 };
  return {
    x: -camera.x / camera.scale,
    y: -camera.y / camera.scale,
    width: view.width / camera.scale,
    height: view.height / camera.scale,
  };
}

/** Moves the page so that its point `at` lies in the middle of the desk, as far as it can go. */
export function centredOn(camera: Camera, view: Desk, page: PageSize, at: Point): Camera {
  const x = view.width / 2 - at.x * camera.scale;
  const y = view.height / 2 - at.y * camera.scale;
  return keepOnDesk({ ...camera, x, y }, view, page);
}

/** How far a page zoomed in moves to make room once the Pencil lifts at `at` on a desk the size of
 *  `view`: a share of the desk away from an edge it lifted near, either way, or nowhere. */
export function roomForPen(view: Size, at: Point): Point {
  const { near, room } = pageZoom.edgeWriting;
  const along = (position: number, length: number) => {
    if (position > length * (1 - near)) return -length * room;
    if (position < length * near) return length * room;
    return 0;
  };
  return { x: along(at.x, view.width), y: along(at.y, view.height) };
}

function keepOnDesk(camera: Camera, view: Desk, page: PageSize): Camera {
  const margin = marginOf(view);
  const along = (
    position: number,
    viewLength: number,
    pageLength: number,
    before: number,
    covered = 0,
  ) => {
    const length = pageLength * camera.scale;
    const room = viewLength - before - margin;
    if (length <= room) return before + (room - length) / 2;
    const larger = length > viewLength + spreadSlop;
    const start = larger ? Math.max(before, covered + deskAtPageEdge) : before;
    const end = larger ? Math.max(margin, deskAtPageEdge) : margin;
    return Math.min(start, Math.max(viewLength - end - length, position));
  };
  return {
    x: along(camera.x, view.width, page.width, leftMargin(view)),
    y: along(camera.y, view.height, page.height, margin, view.covered),
    scale: camera.scale,
  };
}

function marginOf(view: Desk): number {
  return view.margin ?? deskMargin;
}

function leftMargin(view: Desk): number {
  return Math.max(marginOf(view), view.aside ?? 0);
}
