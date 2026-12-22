import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";
import {
  buildsOn,
  idsChangedBy,
  limitsLiftAt,
  needsConnection,
  newId,
  pictureAt,
  picturePath,
} from "../../src/documents";
import { BudgetKind } from "../../src/gen/foyer/documents/v1/budget_pb";
import { ChangeSchema } from "../../src/gen/foyer/documents/v1/change_pb";

type ChangeInit = NonNullable<MessageInitShape<typeof ChangeSchema>["change"]>;

const [milk, home, rent] = [newId(), newId(), newId()];

const made = (change: ChangeInit) => create(ChangeSchema, { change }).change;

const waits = (change: ChangeInit) => needsConnection(made(change), (id) => id === rent);

describe("limitsLiftAt", () => {
  it("is the next midnight UTC, a whole day away at midnight", () => {
    const midnight = Date.UTC(2027, 0, 1);

    expect(limitsLiftAt(Date.UTC(2026, 11, 31, 0, 0, 1))).toBe(midnight);
    expect(limitsLiftAt(midnight - 1)).toBe(midnight);
    expect(limitsLiftAt(midnight)).toBe(Date.UTC(2027, 0, 2));
  });
});

describe("pictureAt", () => {
  it("reads the addresses picturePath writes, and no others", () => {
    const pictureId = newId();

    expect(pictureAt(picturePath(pictureId, "thumbnail"))).toEqual({
      pictureId,
      file: "thumbnail",
    });
    for (const address of [`/new/pictures/${pictureId}`, `/new/pictures/${pictureId}/sketch`]) {
      expect(pictureAt(address)).toBeNull();
    }
  });
});

describe("needsConnection", () => {
  it("lets ticks, moves, new lines and new items wait on the device", () => {
    for (const change of [
      { case: "itemTick", value: { tickId: newId(), itemId: milk } },
      { case: "itemTick", value: { tickId: newId(), itemId: rent } },
      { case: "itemUntick", value: { itemId: rent } },
      { case: "move", value: { id: milk, parentId: home } },
      { case: "lineCreate", value: { lineId: newId(), parentId: home, text: "Eggs" } },
      { case: "itemCreate", value: { itemId: newId(), parentId: rent, title: "Contract" } },
      { case: "delete", value: { id: milk } },
    ] satisfies ChangeInit[]) {
      expect(waits(change)).toBe(false);
    }
  });

  it("holds back sharing a space, and any change to the Budget's plan", () => {
    for (const change of [
      { case: "spaceSetShared", value: { spaceId: home, shared: true } },
      { case: "itemCreate", value: { itemId: newId(), budget: { kind: BudgetKind.EXPENSE } } },
      { case: "lineCreate", value: { lineId: newId(), budgetKind: BudgetKind.EXPENSE } },
      { case: "budgetSetAmount", value: { itemId: rent, amount: 100n } },
      { case: "draftCreate", value: { draftId: newId(), name: "2027" } },
      { case: "itemSetTitle", value: { itemId: rent, title: "Mortgage" } },
      { case: "move", value: { id: rent, parentId: home } },
      { case: "delete", value: { id: rent } },
    ] satisfies ChangeInit[]) {
      expect(waits(change)).toBe(true);
    }
  });
});

describe("what a change is to", () => {
  it("leaves out the document something goes in, which it still builds on", () => {
    const eggs = newId();
    const change = made({ case: "lineCreate", value: { lineId: eggs, parentId: home, text: "" } });

    expect(idsChangedBy(change)).toEqual([eggs]);
    expect(buildsOn(change, new Set([home]))).toBe(true);
    expect(buildsOn(change, new Set([eggs]))).toBe(true);
    expect(buildsOn(change, new Set([milk]))).toBe(false);
  });
});
