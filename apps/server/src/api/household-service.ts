import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import type { ServiceImpl } from "@connectrpc/connect";
import { limitsLiftAt } from "@foyer/shared";
import { HouseholdService, Limit } from "@foyer/shared/gen/foyer/api/v1/household_pb";
import { readAccountUsage } from "../usage";
import { limitsUsed } from "../usage-service";
import { actWithKey } from "./acting";
import { answeredByHousehold } from "./answering";

/** Says what the household shares, to a program that acts as one of its members. */
export const householdService: ServiceImpl<typeof HouseholdService> = {
  ...answeredByHousehold(HouseholdService),

  async getUsage(_, context) {
    const own = await actWithKey(context, (store, key) => store.ownUseFor(key));
    const now = Date.now();
    const used = limitsUsed(own, await readAccountUsage(now));
    const limits = [
      { limit: Limit.REQUESTS, use: used.requests },
      { limit: Limit.LIVE_UPDATES, use: used.liveUpdates },
      { limit: Limit.SAVES, use: used.saves },
      { limit: Limit.READS, use: used.reads },
      { limit: Limit.CONNECTIONS, use: used.connections },
      { limit: Limit.PICTURES_READ, use: used.picturesRead },
      { limit: Limit.SEARCH_BY_MEANING, use: used.searchByMeaning },
      { limit: Limit.STORAGE, use: used.storage },
      { limit: Limit.PICTURES, use: used.pictures },
    ];
    return {
      limits: limits.flatMap(({ limit, use }) =>
        use ? [{ limit, used: use.used, most: use.limit }] : [],
      ),
      startsAgainAt: timestampFromMs(limitsLiftAt(now)),
    };
  },
};
