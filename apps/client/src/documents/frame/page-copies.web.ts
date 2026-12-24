import type { PageParts } from "./parts";

/** Where something lies on the screen. */
export type Box = { top: number; left: number; width: number; height: number };

/** The part of the screen's height that a copy shows. */
export type Part = { from: number; to: number };

/** The views copies are shown in, which a browser makes as it needs them. */
export function CopyViews(): null {
  return null;
}

/** Copies of what's on a page, laid over the pages in `cover` where it is on the screen, to move
 *  while the page itself stays as it is. */
export class PageCopies {
  readonly #cover: HTMLElement;

  constructor(cover: HTMLElement) {
    this.#cover = cover;
  }

  /** A `part` of a page as it's scrolled, with a line of `edgeColour` where the rest of it goes on. */
  ofPage({ page, scroll }: PageParts, part: Part, edgeColour: string): HTMLElement {
    const window = this.#window(part);
    const edge = document.createElement("div");
    edge.style.cssText = "position: absolute; left: 0; right: 0; height: 1px; z-index: 1";
    edge.style[part.from > 0 ? "top" : "bottom"] = "0";
    edge.style.background = edgeColour;
    window.append(edge);
    if (!page) return window;
    const copy = copyOf(page, [], part);
    const { offsetWidth: width, offsetHeight: height } = page;
    lay(copy, { top: -part.from, left: 0, width, height });
    copy.style.visibility = "visible";
    window.append(copy);
    const scrolled = scroll && sameIn(copy, page, scroll);
    if (scrolled) scrolled.scrollTop = scroll.scrollTop;
    return window;
  }

  /** The `part` of a row in `box` that's in sight, without the views in `without`. */
  ofRow(
    row: HTMLElement,
    box: Box,
    part: Part,
    without: readonly (HTMLElement | null)[],
  ): HTMLElement {
    const window = this.#window(part);
    const copy = copyOf(row, without, part);
    lay(copy, { ...box, top: box.top - part.from });
    window.append(copy);
    return window;
  }

  /** The words of a row, as large as `box` but at the screen's top-left corner, from which they're
   *  moved and scaled. */
  ofWords(words: HTMLElement, { width, height }: Box): HTMLElement {
    const copy = copyOf(words, []);
    lay(copy, { top: 0, left: 0, width, height });
    copy.style.transformOrigin = "0 0";
    this.#cover.append(copy);
    return copy;
  }

  /** Takes them all away. */
  remove(): void {
    for (const canvas of this.#cover.querySelectorAll("canvas")) canvas.width = 0;
    this.#cover.replaceChildren();
  }

  #window({ from, to }: Part): HTMLElement {
    const window = document.createElement("div");
    const height = Math.max(0, to - from);
    lay(window, { top: from, left: 0, width: this.#cover.offsetWidth, height });
    window.style.overflow = "clip";
    this.#cover.append(window);
    return window;
  }
}

function lay(element: HTMLElement, { top, left, width, height }: Box) {
  Object.assign(element.style, {
    position: "absolute",
    margin: "0",
    top: `${top}px`,
    left: `${left}px`,
    width: `${width}px`,
    height: `${height}px`,
  });
}

function copyOf(
  element: HTMLElement,
  without: readonly (HTMLElement | null)[],
  part?: Part,
): HTMLElement {
  const copy = element.cloneNode(true) as HTMLElement;
  const paints = copy.querySelectorAll("canvas");
  element.querySelectorAll("canvas").forEach((from, index) => {
    const paint = paints[index];
    if (!paint || !from.width || !from.height) return;
    if (showsIn(from, element, part)) paint.getContext("2d")?.drawImage(from, 0, 0);
    else paint.width = 0;
  });
  for (const part of without) {
    const found = part && sameIn(copy, element, part);
    if (found instanceof HTMLElement) found.style.visibility = "hidden";
  }
  return copy;
}

function showsIn(canvas: HTMLElement, element: HTMLElement, part?: Part): boolean {
  const { top, bottom } = canvas.getBoundingClientRect();
  if (part && (bottom <= part.from || top >= part.to)) return false;
  for (let at = canvas; at !== element && at.parentElement; at = at.parentElement) {
    if (getComputedStyle(at).opacity === "0") return false;
  }
  return true;
}

function sameIn(copy: Element, original: Element, part: Element): Element | undefined {
  const path: number[] = [];
  for (let at = part; at !== original && at.parentElement; at = at.parentElement) {
    path.unshift([...at.parentElement.children].indexOf(at));
  }
  return path.reduce<Element | undefined>((at, index) => at?.children[index], copy);
}
