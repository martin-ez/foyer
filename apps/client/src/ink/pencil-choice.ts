import { useSyncExternalStore } from "react";
import type { PencilTool } from "../../modules/foyer-ink";
import { colours } from "../design/tokens";

/** The inks the Pencil writes in, by name. */
export const inkColours = [
  { name: "Black", colour: inkOf(colours.black) },
  { name: "Blue", colour: inkOf(colours.blue) },
  { name: "Red", colour: inkOf(colours.red) },
] as const;

/** The colours of the inks the Pencil writes in, in order. */
export const inks: readonly number[] = inkColours.map(({ colour }) => colour);

/** What a pen does on every page: its tool, its ink, which the eraser keeps for when the pen comes
 *  back, and whether the mouse draws instead, in the simulator. */
export type PencilChoice = { tool: PencilTool; colour: number; mouseDraws: boolean };

let current: PencilChoice = { tool: "pen", colour: inkColours[0].colour, mouseDraws: false };
const listeners = new Set<() => void>();

/** What a pen does, kept while the app runs, and a way to change it. */
export function usePencilChoice(): [PencilChoice, (change: Partial<PencilChoice>) => void] {
  return [useSyncExternalStore(subscribe, () => current), choosePencil];
}

/** Changes what a pen does, telling those who follow it only if something changed. */
export function choosePencil(change: Partial<PencilChoice>): void {
  const next = { ...current, ...change };
  if (
    next.tool === current.tool &&
    next.colour === current.colour &&
    next.mouseDraws === current.mouseDraws
  ) {
    return;
  }
  current = next;
  for (const listener of listeners) listener();
}

/** The ink named `name`, in any case, such as "blue", if it's one of the Pencil's. */
export function inkNamed(name: string | null): number | undefined {
  const lower = name?.toLowerCase();
  return inkColours.find((ink) => ink.name.toLowerCase() === lower)?.colour;
}

function inkOf(colour: string): number {
  return Number.parseInt(colour.slice(1), 16);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
