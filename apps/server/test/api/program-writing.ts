import { type Client, createClient } from "@connectrpc/connect";
import { BudgetService } from "@foyer/shared/gen/foyer/api/v1/budget_pb";
import type { Row } from "@foyer/shared/gen/foyer/api/v1/document_pb";
import { HabitService } from "@foyer/shared/gen/foyer/api/v1/habit_pb";
import { HistoryService } from "@foyer/shared/gen/foyer/api/v1/history_pb";
import { HouseholdService } from "@foyer/shared/gen/foyer/api/v1/household_pb";
import { ItemService } from "@foyer/shared/gen/foyer/api/v1/item_pb";
import { LineService } from "@foyer/shared/gen/foyer/api/v1/line_pb";
import { SpaceService } from "@foyer/shared/gen/foyer/api/v1/space_pb";
import { expect, vi } from "vitest";
import { type ChangeInit, Device, makeSpace } from "../device";
import { type SignedIn, signIn } from "../open-app";
import { refusalOf, settings, transportWith } from "../programs";

/** A Tuesday morning, two days before Christmas Eve. */
export const tuesday = Date.UTC(2054, 11, 22, 9);

/** What a program connected for a member can call. */
export type Program = {
  connectionId: string;
  items: Client<typeof ItemService>;
  lines: Client<typeof LineService>;
  spaces: Client<typeof SpaceService>;
  history: Client<typeof HistoryService>;
  budget: Client<typeof BudgetService>;
  habits: Client<typeof HabitService>;
  household: Client<typeof HouseholdService>;
};

/** A household with two people, Alex and Sam, each with a device, a program that acts for Sam, and
 *  a shared space and one that only Sam sees. */
export type Household = {
  alex: SignedIn;
  sam: SignedIn;
  alexes: Device;
  sams: Device;
  program: Program;
  home: string;
  presents: string;
};

/** Connects a program for a member from Madrid. */
export async function connect({ token }: SignedIn): Promise<Program> {
  const made = await settings(token).makeKey({ name: "Laptop", timeZone: "Europe/Madrid" });
  const transport = transportWith(made.key);
  return {
    connectionId: made.connection?.id ?? "",
    items: createClient(ItemService, transport),
    lines: createClient(LineService, transport),
    spaces: createClient(SpaceService, transport),
    history: createClient(HistoryService, transport),
    budget: createClient(BudgetService, transport),
    habits: createClient(HabitService, transport),
    household: createClient(HouseholdService, transport),
  };
}

/** Fills the store with that household, on `tuesday`. */
export async function startHousehold(): Promise<Household> {
  vi.useFakeTimers({ toFake: ["Date"], now: tuesday });
  const alex = await signIn("member@example.com");
  const sam = await signIn("housemate@example.com");
  const [alexes, sams] = [new Device(alex.memberId), new Device(sam.memberId)];
  await Promise.all([alexes.sync(), sams.sync()]);
  const home = await makeSpace(sams, "Home");
  const presents = await makeSpace(sams, "Presents", false);
  return { alex, sam, alexes, sams, program: await connect(sam), home, presents };
}

/** Makes changes that the household has to take. */
export async function make(device: Device, ...changes: ChangeInit[]): Promise<void> {
  expect(await device.make(...changes)).toEqual(changes.map(() => null));
}

/** Lets some time go by. */
export function pass(milliseconds: number): void {
  vi.setSystemTime(Date.now() + milliseconds);
}

/** What the rows of a document say, in order, as a member's device shows them. */
export async function wordsIn(device: Device, parentId: string): Promise<string[]> {
  await device.sync();
  return [
    ...[...device.items.values()].map((item) => ({ ...item, words: item.title })),
    ...[...device.lines.values()].map((line) => ({ ...line, words: line.text })),
  ]
    .filter((row) => row.parentId === parentId && row.position !== "")
    .sort((a, b) => (a.position < b.position ? -1 : 1))
    .map(({ words }) => words);
}

/** The ids of rows that a program is given, in order. */
export function idsOf(rows: readonly Row[]): string[] {
  return rows.map(({ row }) => row.value?.id ?? "");
}

/** Takes back the last thing a program did, and gives why it stays, or null. */
export async function undoLast({ history }: Program): Promise<string | null> {
  const [last] = (await history.list({ limit: 1 })).actions;
  return (await refusalOf(history.undo({ actionId: last?.id ?? "" })))?.message ?? null;
}
