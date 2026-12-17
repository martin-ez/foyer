import { describe, expect, it } from "vitest";
import { TaskWords } from "../src/tasks/task-words";

function wordsHeard() {
  const written: [string, boolean][] = [];
  const changes: string[] = [];
  let taps = 0;
  const words = new TaskWords({
    written: (text, typing) => written.push([text, typing]),
    tapped: () => {
      taps += 1;
    },
    changed: (text) => changes.push(text),
  });
  return { words, written, changes, taps: () => taps };
}

describe("TaskWords", () => {
  it("keeps the words written, telling each change, until the Pencil rests", () => {
    const { words, written, changes } = wordsHeard();
    words.inked(true);
    words.write("Call");
    words.write("Call the plumber");
    expect(words.words).toBe("Call the plumber");
    expect(changes).toEqual(["Call", "Call the plumber"]);
    expect(written).toEqual([]);
  });

  it("makes the task of the words once nothing is inked, and waits for more after", () => {
    const { words, written } = wordsHeard();
    words.inked(true);
    words.write("Call the plumber");
    words.inked(false);
    expect(written).toEqual([["Call the plumber", false]]);
    expect(words.words).toBe("");
    words.inked(true);
    words.inked(false);
    expect(written).toHaveLength(1);
  });

  it("waits while a word couldn't be read, until a finger's tap makes the task to type in", () => {
    const { words, written, taps } = wordsHeard();
    words.write("Call the");
    words.unread(true);
    words.inked(false);
    expect(written).toEqual([]);
    words.touched();
    words.unread(false);
    words.tapped();
    expect(written).toEqual([["Call the", true]]);
    expect(taps()).toBe(0);
  });

  it("makes an empty task to type in when a tap finds only words that couldn't be read", () => {
    const { words, written } = wordsHeard();
    words.unread(true);
    words.touched();
    words.unread(false);
    words.tapped();
    expect(written).toEqual([["", true]]);

    const pencil = wordsHeard();
    pencil.words.unread(true);
    pencil.words.pencilTapped();
    expect(pencil.written).toEqual([["", true]]);
  });

  it("makes the task with a tap of the Pencil as with a finger's", () => {
    const { words, written } = wordsHeard();
    words.write("Seeds");
    words.inked(true);
    words.pencilTapped();
    expect(written).toEqual([["Seeds", true]]);
  });

  it("leaves a tap with nothing written to the place, even after a touch that scrolled away", () => {
    const { words, written, taps } = wordsHeard();
    words.tapped();
    words.pencilTapped();
    expect(taps()).toBe(2);
    words.write("Seeds");
    words.touched();
    words.leave();
    words.touched();
    words.tapped();
    expect(taps()).toBe(3);
    expect(written).toEqual([["Seeds", false]]);
  });

  it("makes the task of words still waiting as the place goes, and nothing when there are none", () => {
    const { words, written } = wordsHeard();
    words.leave();
    expect(written).toEqual([]);
    words.write("Seeds");
    words.unread(true);
    words.leave();
    expect(written).toEqual([["Seeds", false]]);
  });
});
