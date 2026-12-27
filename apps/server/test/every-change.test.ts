import { CaptureService } from "@foyer/shared/gen/foyer/capture/v1/capture_pb";
import { type Change, ChangeSchema } from "@foyer/shared/gen/foyer/documents/v1/change_pb";
import { ConnectionService } from "@foyer/shared/gen/foyer/documents/v1/connection_pb";
import { GoogleCalendarService } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { PictureService } from "@foyer/shared/gen/foyer/documents/v1/picture_pb";
import { expect, it } from "vitest";
import { everyCommand } from "../../cli/src/roots";

type Kind = NonNullable<Change["change"]["case"]>;

type DoneWith = { commands: readonly string[] } | { noCommandBecause: string };

const withCommands = (...commands: string[]): DoneWith => ({ commands });

const withNone = (noCommandBecause: string): DoneWith => ({ noCommandBecause });

const everyChange: Record<Kind, DoneWith> = {
  itemCreate: withCommands("item add", "line add", "budget add", "habit add"),
  itemSetTitle: withCommands("item set", "space set", "budget set"),
  itemSetTask: withCommands("item set", "budget set"),
  itemSetWhen: withCommands("item set", "budget set"),
  itemSetRepeat: withCommands("item set", "budget set"),
  itemSetIcon: withCommands("item set", "space set"),
  itemTick: withCommands("item tick"),
  itemUntick: withCommands("item untick"),
  itemTurnIntoText: withNone(
    "The app asks for it by itself, when someone leaves an item they were writing with nothing in it.",
  ),
  lineCreate: withCommands("line add", "budget add"),
  lineSetText: withCommands("line set", "budget set"),
  lineSetKind: withCommands("line set"),
  lineTurnIntoItem: withCommands("line convert"),
  move: withCommands("item move", "line move", "budget move"),
  delete: withCommands("item delete", "line delete", "budget delete", "habit delete"),
  restore: withCommands("history undo"),
  spaceCreate: withCommands("space add"),
  spaceSetShared: withNone(
    "It can't be taken back, so a command only asks for it, and the member confirms in Foyer.",
  ),
  spaceSetColour: withCommands("space set"),
  spaceSetArchived: withCommands("space archive", "space restore"),
  spaceSetShowDone: withCommands("space set"),
  spaceSetPosition: withCommands("space move"),
  paintSet: withCommands("household paint set", "household paint shuffle"),
  budgetSetAmount: withCommands("budget add", "budget set"),
  budgetSetKind: withCommands("budget set", "budget move"),
  debtSetStatement: withCommands("budget statement add"),
  debtDeleteStatement: withCommands("budget statement delete"),
  draftCreate: withCommands("budget draft create"),
  draftRename: withCommands("budget draft rename"),
  draftChange: withCommands("budget add", "budget set", "budget move", "budget delete"),
  draftUndoChange: withCommands("budget draft revert"),
  draftUndoStatement: withCommands("budget draft revert"),
  draftDiscard: withCommands("budget draft discard"),
  draftApply: withCommands("budget draft apply"),
  draftFromVersion: withCommands("budget draft create"),
  occurrenceSet: withCommands("item set", "item skip"),
  habitSetColour: withCommands("habit set", "habit add"),
  habitSetEnded: withCommands("habit delete", "habit restart"),
  puzzleSetExplained: withNone(
    "The app says it by itself, once it has explained the daily puzzle to someone.",
  ),
};

const noConnectionChangesItself =
  "What connects to Foyer is the member's to decide, so a connection can't make, change or remove one.";

const readsOnly = "It changes nothing.";

const everyCall: Record<string, DoneWith> = {
  "GoogleCalendarService.startConnecting": withCommands("calendar google connect"),
  "GoogleCalendarService.turnOff": withCommands("calendar google disconnect"),
  "GoogleCalendarService.listOtherCalendars": withNone(readsOnly),
  "GoogleCalendarService.showOtherCalendar": withCommands("calendar google show"),
  "GoogleCalendarService.hideOtherCalendar": withCommands("calendar google hide"),
  "GoogleCalendarService.setOthersInMonth": withCommands("calendar google month"),
  "PictureService.upload": withCommands("line add"),
  "ConnectionService.lookUpCode": withNone(readsOnly),
  "ConnectionService.approveCode": withNone(noConnectionChangesItself),
  "ConnectionService.declineCode": withNone(noConnectionChangesItself),
  "ConnectionService.lookUpApp": withNone(readsOnly),
  "ConnectionService.approveApp": withNone(noConnectionChangesItself),
  "ConnectionService.makeKey": withNone(noConnectionChangesItself),
  "ConnectionService.listConnections": withNone(readsOnly),
  "ConnectionService.removeConnection": withNone(noConnectionChangesItself),
  "ConnectionService.restoreConnection": withNone(noConnectionChangesItself),
  "ConnectionService.listActions": withNone(readsOnly),
  "ConnectionService.undoAction": withCommands("history undo"),
  "CaptureService.capture": withCommands("item add"),
  "CaptureService.makeKey": withNone(noConnectionChangesItself),
  "CaptureService.removeKey": withNone(noConnectionChangesItself),
  "CaptureService.getKey": withNone(readsOnly),
};

it("has a command, or a reason not to, for each kind of change that the household takes", () => {
  const taken = ChangeSchema.oneofs.flatMap(({ fields }) => fields.map((field) => field.localName));
  expect(Object.keys(everyChange).sort()).toEqual(taken.sort());
});

it("has a command, or a reason not to, for each other call that the app makes", () => {
  const services = [GoogleCalendarService, PictureService, ConnectionService, CaptureService];
  const calls = services.flatMap(({ name, methods }) =>
    methods.map(({ localName }) => `${name}.${localName}`),
  );
  expect(Object.keys(everyCall).sort()).toEqual(calls.sort());
});

it("names commands that exist", () => {
  const paths = everyCommand().map(({ path }) => path);
  const all = [...Object.values(everyChange), ...Object.values(everyCall)];
  const named = all.flatMap((each) => ("commands" in each ? each.commands : []));
  expect(paths).toEqual(expect.arrayContaining(named));
});
