import { describe, expect, it } from "vitest";
import { HeldRow, type RowUnderFinger } from "../src/shell/cards-handle";

function row(): RowUnderFinger {
  return { grip: () => {}, slide: () => {}, back: () => {}, letGo: () => false };
}

describe("HeldRow", () => {
  it("has no row until one takes the finger", () => {
    expect(new HeldRow().row).toBeNull();
  });

  it("gives the row that took the finger, until it stops", () => {
    const held = new HeldRow();
    const shown = row();
    const stop = held.take(shown);
    expect(held.row).toBe(shown);
    stop();
    expect(held.row).toBeNull();
  });

  it("keeps a row that took the finger after the one that stops", () => {
    const held = new HeldRow();
    const leaving = held.take(row());
    const shown = row();
    held.take(shown);
    leaving();
    expect(held.row).toBe(shown);
  });
});
