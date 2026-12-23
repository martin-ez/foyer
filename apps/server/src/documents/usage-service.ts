import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import type { ServiceImpl } from "@connectrpc/connect";
import { limitsLiftAt } from "@foyer/shared/documents";
import type { UsageService } from "@foyer/shared/gen/foyer/documents/v1/usage_pb";
import { signedInMember } from "../signed-in";
import { type AccountCount, freePlanLimits, readAccountUsage } from "../usage";
import { dailyLiveLimit } from "./live";
import { documentsOf } from "./sync";

/** Tells any member how much of the free plan is used: the household's own count of live updates,
 *  and the whole account's other numbers, when the backend can read them. */
export const usageService: ServiceImpl<typeof UsageService> = {
  async getUsage(_, context) {
    await signedInMember(context);
    const store = documentsOf({ headers: context.requestHeader, url: context.url });
    const now = Date.now();
    const [liveUpdates, account] = await Promise.all([
      store.liveUpdatesToday(),
      readAccountUsage(now),
    ]);
    return {
      requests: useOf(account.requests, freePlanLimits.requests),
      saves: useOf(account.saves, freePlanLimits.saves),
      reads: useOf(account.reads, freePlanLimits.reads),
      storage: useOf(account.storage, freePlanLimits.storage),
      liveUpdates: { used: BigInt(liveUpdates), limit: BigInt(dailyLiveLimit) },
      readAt: timestampFromMs(now),
      limitsLiftAt: timestampFromMs(limitsLiftAt(now)),
    };
  },
};

function useOf(count: AccountCount | undefined, limit: number) {
  return count && { used: BigInt(Math.round(count.used)), limit: BigInt(limit) };
}
