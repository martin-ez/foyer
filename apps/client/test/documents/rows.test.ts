import { create } from "@bufbuild/protobuf";
import {
  GoogleConnectionSchema,
  GoogleConnectionState,
  OtherCalendarSchema,
  OtherEventSchema,
} from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { GoneSchema, RowKind } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { describe, expect, it } from "vitest";
import { keyOf, noRows, RowsEditor } from "../../src/documents/sync/rows";

const calendar = (id: string) => create(OtherCalendarSchema, { id, name: "Work" });
const event = (id: string, calendarId: string) =>
  create(OtherEventSchema, { id, calendarId, title: "Stand-up" });
const gone = (kind: RowKind, id: string) => create(GoneSchema, { kind, id });

describe("the rows of Google Calendar", () => {
  it("takes an other calendar away with its events, and leaves the others", () => {
    const editor = new RowsEditor(noRows);
    for (const id of ["work", "football"])
      editor.take({ case: "otherCalendar", value: calendar(id) });
    editor.take({ case: "otherEvent", value: event("standup", "work") });
    editor.take({ case: "otherEvent", value: event("match", "football") });
    const lost = editor.take({ case: "gone", value: gone(RowKind.OTHER_CALENDAR, "work") });
    expect(lost).toEqual(["otherCalendar:work", "otherEvent:standup"]);
    expect([...editor.rows.otherCalendar.keys()]).toEqual(["football"]);
    expect([...editor.rows.otherEvent.keys()]).toEqual(["match"]);
    editor.take({ case: "gone", value: gone(RowKind.OTHER_EVENT, "match") });
    expect(editor.rows.otherEvent.size).toBe(0);
  });

  it("keeps one connection for each member, under the key that says it's gone", () => {
    const editor = new RowsEditor(noRows);
    const { CONNECTED, NEEDS_CONNECTING_AGAIN } = GoogleConnectionState;
    for (const state of [CONNECTED, NEEDS_CONNECTING_AGAIN]) {
      const value = create(GoogleConnectionSchema, { memberId: "ana", state });
      expect(keyOf({ case: "googleConnection", value })).toBe("googleConnection:ana");
      editor.take({ case: "googleConnection", value });
    }
    expect([...editor.rows.googleConnection.values()].map(({ state }) => state)).toEqual([
      NEEDS_CONNECTING_AGAIN,
    ]);
    const lost = editor.take({ case: "gone", value: gone(RowKind.GOOGLE_CONNECTION, "ana") });
    expect(lost).toEqual(["googleConnection:ana"]);
    expect(editor.rows.googleConnection.size).toBe(0);
  });
});
