import { useSyncExternalStore } from "react";
import type { PencilTool } from "../../modules/foyer-ink";
import { colours } from "../design/tokens";

/** The inks the Pencil writes in, by name. */
export const inkColours = [
  { name: "Black", colour: inkOf(colours.black) },
  { name: "Blue", colour: inkOf(colours.blue) },
  { name: "Red", colour: inkOf(colours.red) },
] as const;

/** What the Pencil does on every page, and whether the mouse draws instead, in the simulator. */
export type PencilChoice = { tool: PencilTool; colour: number; mouseDraws: boolean };

let current: PencilChoice = { tool: "pen", colour: inkColours[0].colour, mouseDraws: false };
const listeners = new Set<() => void>();

/** What the Pencil does, kept while the app runs, and a way to change it. */
export function usePencilChoice(): [PencilChoice, (change: Partial<PencilChoice>) => void] {
  return [useSyncExternalStore(subscribe, () => current), choose];
}

function inkOf(colour: string): number {
  return Number.parseInt(colour.slice(1), 16);
}

function choose(change: Partial<PencilChoice>): void {
  current = { ...current, ...change };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
