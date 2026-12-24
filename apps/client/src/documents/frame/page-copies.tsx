import type { HostInstance } from "react-native";
import { StyleSheet } from "react-native";
import { CopyView, copyViews, type ViewCopy } from "../../../modules/documents";
import { fromCorner } from "../design/views";
import { tagOf } from "../ipad/elements";
import type { PageParts } from "./parts";

/** Where something lies on the screen. */
export type Box = { top: number; left: number; width: number; height: number };

/** The part of the screen's height that a copy shows. */
export type Part = { from: number; to: number };

const pieces = ["above the row", "below the row", "the row", "its name"];

/** The views copies are shown in, which are there before anything is copied, since React Native
 *  only makes a view as it draws the page. */
export function CopyViews() {
  return pieces.map((piece) => (
    <CopyView key={piece} style={[StyleSheet.absoluteFill, fromCorner]} />
  ));
}

/** Copies of what's on a page, laid over the pages in `cover` where it is on the screen, to move
 *  while the page itself stays as it is. */
export class PageCopies {
  readonly #free: HTMLElement[];
  readonly #copies: ViewCopy[] = [];

  constructor(cover: HTMLElement) {
    this.#free = [...cover.children] as HTMLElement[];
  }

  /** A `part` of a page as it's scrolled, with a line of `edgeColour` where the rest of it goes on. */
  ofPage({ page }: PageParts, part: Part, edgeColour: string): HTMLElement {
    const line = { colour: edgeColour, isFirst: part.from > 0 };
    return this.#copy(page, { left: 0, top: 0, ...part, line });
  }

  /** The `part` of a row in `box` that's in sight, without the views in `without`. */
  ofRow(
    row: HTMLElement,
    { left, top }: Box,
    part: Part,
    without: readonly (HTMLElement | null)[],
  ): HTMLElement {
    const leftOut = without.filter((each) => each !== null);
    return this.#copy(row, { left, top, ...part, line: null }, leftOut);
  }

  /** The words of a row, as large as `box` but at the screen's top-left corner, from which they're
   *  moved and scaled. */
  ofWords(words: HTMLElement, { height }: Box): HTMLElement {
    return this.#copy(words, { left: 0, top: 0, from: 0, to: height, line: null });
  }

  /** Takes them all away. */
  remove(): void {
    const empty = this.#copies.splice(0).map(({ into }) => ({ into }));
    setTimeout(() => copyViews(empty));
  }

  #copy(
    view: HTMLElement | null,
    copy: Omit<ViewCopy, "into" | "of" | "without">,
    without: readonly HTMLElement[] = [],
  ): HTMLElement {
    const shown = this.#free.shift() as HTMLElement;
    if (!view) return shown;
    for (const each of [view, ...without]) drawApart(each);
    if (this.#copies.length === 0) setTimeout(() => copyViews([...this.#copies]));
    const [into, of] = [tagOf(shown), tagOf(view)];
    this.#copies.push({ into, of, ...copy, without: without.map(tagOf) });
    return shown;
  }
}

/** Has React Native draw `view` as a view of its own, which one that only lays others out isn't. */
function drawApart(view: HTMLElement) {
  (view as unknown as HostInstance).setNativeProps({ collapsable: false });
}
