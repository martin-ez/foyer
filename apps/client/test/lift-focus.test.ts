import { describe, expect, it } from "vitest";
import { FocusKeptFromLift } from "../src/text/lift-focus";

const inLine = (lineId: string) => ({ lineId, selection: { start: 2, end: 2 } });

describe("FocusKeptFromLift", () => {
  it("lets a line's field take the keyboard's focus when no finger has lifted it", () => {
    expect(new FocusKeptFromLift(500).focused(0)).toBe("stays");
  });

  it("takes the focus out of the lines while a finger lifts a line, when none had it", () => {
    const kept = new FocusKeptFromLift(500);
    kept.lifted("milk", null);

    expect(kept.focused(10_000)).toBeNull();
  });

  it("gives the focus back to the line the caret was in while another line is lifted", () => {
    const kept = new FocusKeptFromLift(500);
    kept.lifted("milk", inLine("eggs"));

    expect(kept.focused(1_000)).toEqual(inLine("eggs"));
  });

  it("keeps the focus in a line lifted with the caret in it", () => {
    const kept = new FocusKeptFromLift(500);
    kept.lifted("milk", inLine("milk"));

    expect(kept.focused(1_000)).toBe("stays");
  });

  it("gives the focus back for a moment after the finger lets go, and then lets the field keep it", () => {
    const kept = new FocusKeptFromLift(500);
    kept.lifted("milk", null);
    kept.letGo(1_000);

    expect(kept.focused(1_500)).toBeNull();
    expect(kept.focused(1_501)).toBe("stays");
    expect(kept.focused(1_502)).toBe("stays");
  });

  it("lets the field keep the focus at once after the finger lets go, when it waits for no moment", () => {
    const kept = new FocusKeptFromLift(0);
    kept.lifted("milk", null);
    kept.letGo(1_000);

    expect(kept.focused(1_001)).toBe("stays");
  });
});
