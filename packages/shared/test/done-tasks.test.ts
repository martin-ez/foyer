import { create } from "@bufbuild/protobuf";
import { hidesDone } from "@foyer/shared";
import { ItemSchema } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { expect, it } from "vitest";

const { ORDINARY, INBOX, BUDGET, HABITS } = SpaceKind;

it.each([
  ["a space that shows them", { kind: ORDINARY, showDone: true }, false],
  ["a space that hides them", { kind: ORDINARY, showDone: false }, true],
  ["an Inbox, whatever is stored for it", { kind: INBOX, showDone: true }, true],
  ["the Budget", { kind: BUDGET, showDone: false }, false],
  ["Habits", { kind: HABITS, showDone: false }, false],
  ["an item that isn't a space", undefined, false],
])("says whether done tasks leave the page of %s", (_, space, hides) => {
  expect(hidesDone(create(ItemSchema, space ? { space } : {}))).toBe(hides);
});
