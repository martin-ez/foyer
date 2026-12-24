import { create } from "@bufbuild/protobuf";
import { spacesInOrder } from "@foyer/shared/documents";
import { ItemSchema } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind, SpacePositionSchema } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { expect, it } from "vitest";

const space = (id: string, kind = SpaceKind.ORDINARY) =>
  create(ItemSchema, { id, spaceId: id, space: { kind } });

const placed = (spaceId: string, position: string) =>
  create(SpacePositionSchema, { spaceId, position });

it("puts the spaces people made in a member's order, those they never placed last", () => {
  const items = [
    space("inbox", SpaceKind.INBOX),
    space("4-new"),
    space("3-new"),
    space("1-home"),
    space("2-garden"),
    space("budget", SpaceKind.BUDGET),
    create(ItemSchema, { id: "item", spaceId: "1-home" }),
  ];
  const positions = [placed("1-home", "k"), placed("2-garden", "b")];

  const ids = spacesInOrder(items, positions).map(({ id }) => id);

  expect(ids).toEqual(["2-garden", "1-home", "3-new", "4-new"]);
});
