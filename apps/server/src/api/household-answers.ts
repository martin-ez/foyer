import { defaultPaint, wholePaint } from "@foyer/shared/documents";
import type { HouseholdService } from "@foyer/shared/gen/foyer/api/v1/household_pb";
import type { Answers } from "./answering";

/** How the household answers `HouseholdService`, but for what the free plan's use takes of the whole
 *  account. */
export const householdAnswers: Omit<Answers<typeof HouseholdService>, "getUsage"> = {
  get(_, { view }) {
    const members = view.read("member").sort((one, other) => (one.id < other.id ? -1 : 1));
    return {
      members: members.map(({ id, name }) => ({ id, name })),
      actsFor: view.memberId,
      currency: view.currency,
    };
  },

  getPaint(_, { view }) {
    const paint = view.read("household")[0]?.paint;
    return { paint: paint ? wholePaint(paint) : defaultPaint };
  },
};
