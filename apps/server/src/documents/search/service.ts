import type { ServiceImpl } from "@connectrpc/connect";
import type { SearchService } from "@foyer/shared/gen/foyer/search/v1/search_pb";
import { householdOfCall, signedInMember } from "../../signed-in";

/** Finds what a member is looking for among what they can see. */
export const searchService: ServiceImpl<typeof SearchService> = {
  async search({ typed, limit, withWords }, context) {
    const member = await signedInMember(context);
    const results = await householdOfCall(context).search(member.id, { typed, limit, withWords });
    return { results };
  },
};
