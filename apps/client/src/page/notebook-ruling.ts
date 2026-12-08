import type { PageGuides, PageSize } from "@foyer/shared";
import { notebookPrint } from "../design/tokens";
import type { Ruling } from "./page-drawing";

/** What an item's page prints under its ink for its guides, in its own points: dots, a grid of
 *  whole squares or lines, stopping short of its sides and foot, below room for a heading at its
 *  top; or nothing for blank guides. */
export function notebookRuling(guides: PageGuides, size: PageSize): Ruling {
  const { top, sides, bottom, apart } = notebookPrint.guides;
  const across = stepsBetween(sides, size.width - sides, apart);
  const down = stepsBetween(top, size.height - bottom, apart);
  const left = across[0] ?? sides;
  const right = across.at(-1) ?? left;
  const foot = down.at(-1) ?? top;
  const printed: Ruling = { lines: [], guides: [], margins: [] };
  switch (guides) {
    case "blank":
      return printed;
    case "dots":
      return { ...printed, dots: down.flatMap((y) => across.map((x) => ({ x, y }))) };
    case "grid":
      return {
        ...printed,
        notebookGuides: [
          ...across.map((x) => ({ from: { x, y: top }, to: { x, y: foot } })),
          ...down.map((y) => ({ from: { x: left, y }, to: { x: right, y } })),
        ],
      };
    case "lines":
      return {
        ...printed,
        notebookGuides: down.map((y) => ({
          from: { x: sides, y },
          to: { x: size.width - sides, y },
        })),
      };
  }
}

function stepsBetween(from: number, to: number, apart: number): number[] {
  const count = Math.max(0, Math.floor((to - from) / apart) + 1);
  return Array.from({ length: count }, (_, step) => from + step * apart);
}
