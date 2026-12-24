import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import type { ServiceImpl } from "@connectrpc/connect";
import { limitsLiftAt, pictureStorageLimit } from "@foyer/shared/documents";
import type { UsageService } from "@foyer/shared/gen/foyer/documents/v1/usage_pb";
import { householdOfCall, signedInMember } from "../signed-in";
import { freePlanLimits, readAccountUsage } from "../usage";
import { connectionsShare, type ShareUsed } from "./connections";
import { dailyLiveLimit } from "./live";

/** Tells any member how much of the free plan is used: the household's own counts of live updates,
 *  of what its pictures take and of what its connections used of their share, and the whole
 *  account's other numbers, when the backend can read them. */
export const usageService: ServiceImpl<typeof UsageService> = {
  async getUsage(_, context) {
    await signedInMember(context);
    const now = Date.now();
    const [own, account] = await Promise.all([
      householdOfCall(context).ownUse(),
      readAccountUsage(now),
    ]);
    return {
      requests: useOf(account.requests, freePlanLimits.requests),
      saves: useOf(account.saves, freePlanLimits.saves),
      reads: useOf(account.reads, freePlanLimits.reads),
      storage: useOf(account.storage, freePlanLimits.storage),
      pictures: { used: BigInt(own.pictures), limit: BigInt(pictureStorageLimit) },
      liveUpdates: { used: BigInt(own.liveUpdates), limit: BigInt(dailyLiveLimit) },
      connections: closestToItsLimit(own.connections),
      readAt: timestampFromMs(now),
      limitsLiftAt: timestampFromMs(limitsLiftAt(now)),
    };
  },
};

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
