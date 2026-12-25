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
 *  while the page itself stays as it is. They're there once `show` is called, all at once, so that
 *  measuring for one never lays out another. */
export class PageCopies {
  readonly #cover: HTMLElement;
  readonly #top: number;
  readonly #width: number;
  readonly #copies: HTMLElement[] = [];
  readonly #scrolled: { copy: Element; to: number }[] = [];

  constructor(cover: HTMLElement) {
    this.#cover = cover;
    this.#top = cover.getBoundingClientRect().top;
    this.#width = cover.offsetWidth;
  }

  /** A `part` of a page as it's scrolled, with a line of `edgeColour` where the rest of it goes on.
   *  The rows that are out of it only take up their room, since drawing them all takes long. */
  ofPage({ page, scroll, rows }: PageParts, part: Part, edgeColour: string): HTMLElement {
    const window = this.#window(part);
    const edge = document.createElement("div");
    edge.style.cssText = "position: absolute; left: 0; right: 0; height: 1px; z-index: 1";
    edge.style[part.from > 0 ? "top" : "bottom"] = "0";
    edge.style.background = edgeColour;
    window.append(edge);
    if (!page) return window;
    const copy = copyOf(page, [], (canvas) => !this.#isOutOf(part, canvas));
    for (const { row } of rows.values()) {
      if (row && this.#isOutOf(part, row)) leaveOnlyRoom(sameIn(copy, page, row), row);
    }
    const { offsetWidth: width, offsetHeight: height } = page;
    lay(copy, { top: -part.from, left: 0, width, height });
    copy.style.visibility = "visible";
    window.append(copy);
    const scrolled = scroll && scroll.scrollTop > 0 && sameIn(copy, page, scroll);
    if (scrolled) this.#scrolled.push({ copy: scrolled, to: scroll.scrollTop });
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
    const copy = copyOf(row, without);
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
    this.#copies.push(copy);
    return copy;
  }

  /** Shows the copies made so far. */
  show(): void {
    this.#cover.append(...this.#copies);
    for (const { copy, to } of this.#scrolled) copy.scrollTop = to;
  }

  /** Takes them all away. */
  remove(): void {
    for (const canvas of this.#cover.querySelectorAll("canvas")) canvas.width = 0;
    this.#cover.replaceChildren();
  }

  #isOutOf({ from, to }: Part, element: HTMLElement): boolean {
    const { top, bottom } = element.getBoundingClientRect();
    const start = this.#top;
    return bottom - start <= from || top - start >= to;
  }

  #window({ from, to }: Part): HTMLElement {
    const window = document.createElement("div");
    const height = Math.max(0, to - from);
    lay(window, { top: from, left: 0, width: this.#width, height });
    window.style.overflow = "clip";
    this.#copies.push(window);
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

function leaveOnlyRoom(copy: Element | undefined, { offsetHeight }: HTMLElement) {
  if (!(copy instanceof HTMLElement)) return;
  copy.style.height = `${offsetHeight}px`;
  copy.replaceChildren();
}

function copyOf(
  element: HTMLElement,
  without: readonly (HTMLElement | null)[],
  isInside: (canvas: HTMLElement) => boolean = () => true,
): HTMLElement {
  const copy = element.cloneNode(true) as HTMLElement;
  const paints = copy.querySelectorAll("canvas");
  element.querySelectorAll("canvas").forEach((from, index) => {
    const paint = paints[index];
    if (!paint || !from.width || !from.height) return;
    if (isInside(from) && isShowing(from, element)) paint.getContext("2d")?.drawImage(from, 0, 0);
    else paint.width = 0;
  });
  for (const part of without) {
    const found = part && sameIn(copy, element, part);
    if (found instanceof HTMLElement) found.style.visibility = "hidden";
  }
  return copy;
}

function isShowing(canvas: HTMLElement, element: HTMLElement): boolean {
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
