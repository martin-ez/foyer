import { create } from "@bufbuild/protobuf";
import { SpaceKind, SpaceSchema } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { describe, expect, it } from "vitest";
import { addedTo, captureDay, startOfCapture } from "../src/capture/capture-start";

const inbox = create(SpaceSchema, {
  id: "019a8f4e-5c00-7000-8000-0000000000a0",
  kind: SpaceKind.INBOX,
});
const home = create(SpaceSchema, {
  id: "019a8f4e-5c00-7000-8000-0000000000a1",
  kind: SpaceKind.SHARED,
  name: "Home",
});
const spaces = [inbox, home];
const nothingDropped = { space: false, date: false };
const today = "2026-12-08";

describe("startOfCapture", () => {
  it("starts in the space the view says", () => {
    expect(startOfCapture({ spaceId: home.id }, spaces, nothingDropped)).toEqual({
      space: home,
      date: null,
    });
  });

  it("starts dated the day the view says, in the Inbox", () => {
    expect(startOfCapture({ date: today }, spaces, nothingDropped)).toEqual({
      space: null,
      date: today,
    });
  });

  it("starts in the Inbox with no date when the view says nothing", () => {
    expect(startOfCapture({}, spaces, nothingDropped)).toEqual({ space: null, date: null });
  });

  it("names no space for the Inbox's own view", () => {
    expect(startOfCapture({ spaceId: inbox.id }, spaces, nothingDropped).space).toBeNull();
  });

  it("starts in the Inbox from a space that isn't among the member's spaces, such as an archived one", () => {
    const archived = "019a8f4e-5c00-7000-8000-0000000000a9";

    expect(startOfCapture({ spaceId: archived }, spaces, nothingDropped).space).toBeNull();
  });

  it("dates a task and an event, and starts a note undated, in the space the view says", () => {
    const start = { spaceId: home.id, date: today };

    for (const kind of ["task", "event"] as const) {
      expect(startOfCapture(start, spaces, nothingDropped, kind)).toEqual({
        space: home,
        date: today,
      });
    }
    expect(startOfCapture(start, spaces, nothingDropped, "note")).toEqual({
      space: home,
      date: null,
    });
  });

  it("leaves out a dropped day for an event, as for a task", () => {
    const start = { date: today };

    expect(startOfCapture(start, spaces, { space: false, date: true }, "event").date).toBeNull();
  });

  it("leaves out what was dropped", () => {
    const start = { spaceId: home.id, date: today };

    expect(startOfCapture(start, spaces, { space: true, date: false })).toEqual({
      space: null,
      date: today,
    });
    expect(startOfCapture(start, spaces, { space: false, date: true })).toEqual({
      space: home,
      date: null,
    });
  });
});

describe("captureDay", () => {
  it("names today Today, and any other day as a list's second line does", () => {
    expect(captureDay(today, today, "en-GB")).toBe("Today");
    expect(captureDay("2026-12-11", today, "en-GB")).toBe("Fri 11 Dec");
  });
});

describe("addedTo", () => {
  it("says which space the task went to", () => {
    expect(addedTo(" Bins out ", { space: home, date: null }, today)).toBe(
      "Added “Bins out” to Home",
    );
  });

  it("says the Inbox, and the day it's dated", () => {
    expect(addedTo("Bins out", { space: null, date: today }, today)).toBe(
      "Added “Bins out” to Inbox, dated today",
    );
    expect(addedTo("Bins out", { space: null, date: "2026-12-11" }, today, "en-GB")).toBe(
      "Added “Bins out” to Inbox, dated Fri 11 Dec",
    );
  });
});
