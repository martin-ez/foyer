import { vi } from "vitest";
import type { Browser } from "../src/frame/browser";

/** A tab of a browser with its own history, which keeps things for itself and for the device. */
export class PretendBrowser {
  entries: { address: string; at: number | null }[];
  index = 0;
  tab: string | null = null;
  device: string | null = null;
  lately: string | null = null;
  puzzles: string | null = null;
  halfway: string | null = null;
  #popped: (shownAlready: boolean) => void = () => {};
  #seen = { left: () => {}, back: () => {} };

  constructor(address: string) {
    this.entries = [{ address, at: null }];
  }

  get address() {
    return this.entries[this.index]?.address;
  }

  /** The browser as Foyer sees it when it opens. */
  load(): Browser {
    const kept = (name: "tab" | "device" | "lately" | "puzzles" | "halfway") => ({
      read: () => JSON.parse(this[name] ?? "null"),
      write: (value: unknown) => {
        this[name] = JSON.stringify(value);
      },
    });
    return {
      pathname: () => this.address ?? "",
      at: () => this.entries[this.index]?.at ?? null,
      push: (at, address) => {
        this.entries = [...this.entries.slice(0, this.index + 1), { address, at }];
        this.index += 1;
      },
      replace: (at, address) => {
        this.entries[this.index] = { address, at };
      },
      go: (by) => {
        setTimeout(() => this.go(by), 5);
      },
      whenPopped: (popped) => {
        this.#popped = popped;
      },
      whenSeen: (seen) => {
        this.#seen = seen;
      },
      entries: kept("tab"),
      lastPlace: kept("device"),
      openedLately: kept("lately"),
      madePuzzles: kept("puzzles"),
      halfwayPuzzles: kept("halfway"),
      now: () => Date.now(),
    };
  }

  /** Goes back or forward. */
  go(by: number, shownAlready = false) {
    if (!this.entries[this.index + by]) return;
    this.index += by;
    this.#popped(shownAlready);
  }

  /** Hides the tab for a while. */
  leaveFor(time: number) {
    this.#seen.left();
    vi.advanceTimersByTime(time);
    this.#seen.back();
  }
}
