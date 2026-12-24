import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import type { ServiceImpl } from "@connectrpc/connect";
import { limitsLiftAt, pictureStorageLimit } from "@foyer/shared/documents";
import type { UsageService } from "@foyer/shared/gen/foyer/documents/v1/usage_pb";
import { signedInMember } from "../signed-in";
import { type AccountCount, freePlanLimits, readAccountUsage } from "../usage";
import { dailyLiveLimit } from "./live";
import { documentsOf } from "./sync";

/** Tells any member how much of the free plan is used: the household's own counts of live updates
 *  and of what its pictures take, and the whole account's other numbers, when the backend can read
 *  them. */
export const usageService: ServiceImpl<typeof UsageService> = {
  async getUsage(_, context) {
    await signedInMember(context);
    const store = documentsOf({ headers: context.requestHeader, url: context.url });
    const now = Date.now();
    const [own, account] = await Promise.all([store.ownUse(), readAccountUsage(now)]);
    return {
      requests: useOf(account.requests, freePlanLimits.requests),
      saves: useOf(account.saves, freePlanLimits.saves),
      reads: useOf(account.reads, freePlanLimits.reads),
      storage: useOf(account.storage, freePlanLimits.storage),
      pictures: { used: BigInt(own.pictures), limit: BigInt(pictureStorageLimit) },
      liveUpdates: { used: BigInt(own.liveUpdates), limit: BigInt(dailyLiveLimit) },
      readAt: timestampFromMs(now),
      limitsLiftAt: timestampFromMs(limitsLiftAt(now)),
    };
  },
};

function useOf(count: AccountCount | undefined, limit: number) {
  return count && { used: BigInt(Math.round(count.used)), limit: BigInt(limit) };
}
