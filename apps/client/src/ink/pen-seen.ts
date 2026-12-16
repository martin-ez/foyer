import { useSyncExternalStore } from "react";
import { keepPen, readKeptPen } from "./kept-pen";

const day = 24 * 60 * 60 * 1000;

/** How long a device remembers a pen after it last touched a page, in milliseconds. */
export const penRemembered = 30 * day;

/** Whether a device that a pen last touched at `touchedAt`, or never when null, still remembers
 *  it at `now`. */
export function remembersPen(touchedAt: number | null, now: number): boolean {
  return touchedAt !== null && now - touchedAt < penRemembered;
}

/** Where a device keeps when a pen last touched a page. */
export type PenKept = { read(): number | null; keep(touchedAt: number): void };

/** Whether a device a pen has touched should know it's here: from when it kept a touch, at most
 *  once a day, until it forgets the pen. */
export class PenMemory {
  #kept: PenKept;
  #now: () => number;
  #seen: boolean;
  #keptAt: number | null;
  #listeners = new Set<() => void>();

  constructor(kept: PenKept, now: () => number) {
    this.#kept = kept;
    this.#now = now;
    this.#keptAt = kept.read();
    this.#seen = remembersPen(this.#keptAt, now());
  }

  /** Whether the device knows a pen is here. */
  seen = (): boolean => this.#seen;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Hears a pen touch a page, or hover over one, and keeps when, at most once a day. */
  touched = (): void => {
    const now = this.#now();
    if (this.#keptAt === null || Math.abs(now - this.#keptAt) >= day) {
      this.#keptAt = now;
      this.#kept.keep(now);
    }
    if (this.#seen) return;
    this.#seen = true;
    for (const listener of this.#listeners) listener();
  };
}

let memory: PenMemory | null = null;

function penMemory(): PenMemory {
  memory ??= new PenMemory(
    { read: readKeptPen, keep: (touchedAt) => void keepPen(touchedAt) },
    Date.now,
  );
  return memory;
}

/** Whether this device has seen a pen on a page within `penRemembered`, which shows the tools to
 *  write with. */
export function usePenSeen(): boolean {
  const pens = penMemory();
  return useSyncExternalStore(pens.subscribe, pens.seen);
}

/** Tells this device that a pen touched a page, or hovered over one. */
export function penTouched(): void {
  penMemory().touched();
}
