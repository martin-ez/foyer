import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import type { ServiceImpl } from "@connectrpc/connect";
import { limitsLiftAt, pictureStorageLimit } from "@foyer/shared";
import type { UsageService } from "@foyer/shared/gen/foyer/documents/v1/usage_pb";
import { connectionsShare, type ShareUsed } from "./connections";
import type { Documents } from "./documents";
import { dailyLiveLimit } from "./live";
import { mostReadInADay } from "./search/reading";
import { householdOfCall, signedInMember } from "./signed-in";
import { type AccountUsage, freePlanLimits, readAccountUsage } from "./usage";

/** Tells any member how much of the free plan is used: the household's own counts of live updates,
 *  of what its pictures take, of what its connections used of their share and of the pictures it
 *  read, and the whole account's other numbers, when the backend can read them. */
export const usageService: ServiceImpl<typeof UsageService> = {
  async getUsage(_, context) {
    await signedInMember(context);
    const now = Date.now();
    const [own, account] = await Promise.all([
      householdOfCall(context).ownUse(),
      readAccountUsage(now),
    ]);
    return {
      ...limitsUsed(own, account),
      readAt: timestampFromMs(now),
      limitsLiftAt: timestampFromMs(limitsLiftAt(now)),
    };
  },
};

/** How much of each limit is used, of what the household counts itself and the whole account's
 *  other numbers. One that couldn't be read is undefined. */
export function limitsUsed(own: ReturnType<Documents["ownUse"]>, account: AccountUsage) {
  return {
    requests: useOf(account.requests, freePlanLimits.requests),
    saves: useOf(account.saves, freePlanLimits.saves),
    reads: useOf(account.reads, freePlanLimits.reads),
    storage: useOf(account.storage, freePlanLimits.storage),
    pictures: useOf(own.pictures, pictureStorageLimit),
    liveUpdates: useOf(own.liveUpdates, dailyLiveLimit),
    connections: closestToItsLimit(own.connections),
    picturesRead: useOf(own.picturesRead, mostReadInADay),
    searchByMeaning: useOf(account.searchByMeaning, freePlanLimits.searchByMeaning),
  };
}

function closestToItsLimit(used: ShareUsed) {
  const parts = (["requests", "written", "read"] as const).map((part) => ({
    used: used[part],
    limit: connectionsShare[part],
  }));
  const [closest] = parts.sort((one, other) => other.used / other.limit - one.used / one.limit);
  return closest && useOf(closest.used, closest.limit);
}

function useOf(used: number | undefined, limit: number) {
  return used === undefined ? undefined : { used: BigInt(Math.round(used)), limit: BigInt(limit) };
}
