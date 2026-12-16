import { typingPause } from "./block-drafts";
import type { Line, Typing } from "./lines";

/** How many changes Undo can take back. */
export const undoLimit = 100;

type Step = { before: Typing; typingIn: string | null; at: number };

/** The changes someone made to lines, which Undo takes back one at a time, newest first. Typing
 *  that goes on in one line joins the change before it until it pauses. */
export class LineUndo {
  #steps: Step[] = [];

  /** Remembers the lines as they were before a change: typing in the line `typingIn`, or any other
   *  change when it's null. */
  keep(before: Typing, typingIn: string | null, at: number): void {
    const last = this.#steps[this.#steps.length - 1];
    if (typingIn !== null && last?.typingIn === typingIn && at - last.at < typingPause) {
      last.at = at;
      return;
    }
    this.#steps.push({ before, typingIn, at });
    if (this.#steps.length > undoLimit) this.#steps.shift();
  }

  /** The lines as they were before the last change remembered, or null when there's none. Lines
   *  gone since come back with new ids, since a deleted line's id is never used again. */
  undo(now: Typing, newId: () => string): Typing | null {
    const step = this.#steps.pop();
    if (!step) return null;
    const present = new Set(now.lines.map(({ id }) => id));
    const renamed = new Map<string, string>();
    for (const { id } of step.before.lines) if (!present.has(id)) renamed.set(id, newId());
    if (renamed.size > 0) {
      for (const each of this.#steps) each.before = renamedIn(each.before, renamed);
    }
    return renamedIn(step.before, renamed);
  }

  /** Forgets every change, as when typing stops. */
  forget(): void {
    this.#steps = [];
  }
}

function renamedIn(typing: Typing, renamed: ReadonlyMap<string, string>): Typing {
  if (renamed.size === 0) return typing;
  const name = (id: string) => renamed.get(id) ?? id;
  const lines = typing.lines.map((line): Line => ({ ...line, id: name(line.id) }));
  const caret = { ...typing.caret, lineId: name(typing.caret.lineId) };
  const picked = typing.picked && { from: name(typing.picked.from), to: name(typing.picked.to) };
  return { lines, caret, picked };
}
