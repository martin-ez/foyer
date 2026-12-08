import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import type { ServiceImpl } from "@connectrpc/connect";
import { liveLimitLiftsAt } from "@foyer/shared";
import type { UsageService } from "@foyer/shared/gen/foyer/usage/v1/usage_pb";
import { theHousehold } from "./household";
import { dailyPointLimit } from "./live";
import { signedInMember } from "./signed-in";
import { type AccountCount, freePlanLimits, readAccountUsage } from "./usage";

/** Tells any member how much of the free plan the account has used: the household's own count of
 *  real-time updates, and the rest from Cloudflare's analytics, when the backend can read them. */
export const usageService: ServiceImpl<typeof UsageService> = {
  async getUsage(_, context) {
    await signedInMember(context);
    const now = Date.now();
    const [positions, account] = await Promise.all([
      theHousehold().positionsToday(),
      readAccountUsage(now),
    ]);
    return {
      requests: account.requests && usage(account.requests, freePlanLimits.requests),
      realtimeUpdates: usage({ used: positions, fromPreview: 0 }, dailyPointLimit),
      storage: account.storage && usage(account.storage, freePlanLimits.storage),
      saves: account.saves && usage(account.saves, freePlanLimits.saves),
      reads: account.reads && usage(account.reads, freePlanLimits.reads),
      readAt: timestampFromMs(now),
      resetsAt: timestampFromMs(liveLimitLiftsAt(now)),
    };
  },
};

function usage({ used, fromPreview }: AccountCount, limit: number) {
  return {
    used: BigInt(Math.round(used)),
    fromPreview: BigInt(Math.round(fromPreview)),
    limit: BigInt(limit),
  };
}
