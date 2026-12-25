import { reset } from "cloudflare:test";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import { Code } from "@connectrpc/connect";
import { HouseholdService, Limit } from "@foyer/shared/gen/foyer/api/v1/household_pb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { connectionsShare } from "../../src/documents/connections";
import { change, Device } from "../documents/device";
import { type SignedIn, signIn } from "../documents/open-app";
import { programOf, programWithoutKey, refusalOf } from "../programs";

let alex: SignedIn;
let sam: SignedIn;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2054, 11, 22, 9) });
  alex = await signIn("member@example.com");
  vi.setSystemTime(Date.now() + 1000);
  sam = await signIn("housemate@example.com");
});

afterEach(async () => {
  vi.useRealTimers();
  await reset();
});

const household = () => programOf(sam, HouseholdService);

it("says who is in it, and who the program acts for", async () => {
  expect(await (await household()).get({})).toMatchObject({
    members: [
      { id: alex.memberId, name: "member" },
      { id: sam.memberId, name: "housemate" },
    ],
    actsFor: sam.memberId,
  });
});

it("says how much of the free plan is used, but for what it can't read", async () => {
  const { limits, startsAgainAt } = await (await household()).getUsage({});

  expect(startsAgainAt && timestampMs(startsAgainAt)).toBe(Date.UTC(2054, 11, 23));
  expect(limits.map(({ limit }) => limit)).toEqual([
    Limit.LIVE_UPDATES,
    Limit.CONNECTIONS,
    Limit.PICTURES,
  ]);
  const share = limits.find(({ limit }) => limit === Limit.CONNECTIONS);
  expect(Object.values(connectionsShare).map(BigInt)).toContain(share?.most);
});

it("gives the paint everyone sees", async () => {
  const paint = {
    ...{ strength: 0.5, edges: 0.25, colours: 1, variety: 0, shuffle: 7 },
    ...{ grain: 0.75, rims: 0.1, blooms: 0 },
  };
  expect(await new Device(alex.memberId).make(change("paintSet", { paint }))).toEqual([null]);

  expect((await (await household()).getPaint({})).paint).toMatchObject(paint);
});

it("answers nobody without a key", async () => {
  const program = programWithoutKey(HouseholdService);
  const refused = await Promise.all(
    [program.get({}), program.getUsage({}), program.getPaint({})].map(refusalOf),
  );
  expect(refused.every((why) => why?.code === Code.Unauthenticated)).toBe(true);
});
