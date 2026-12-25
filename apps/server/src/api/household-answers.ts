import { Code } from "@connectrpc/connect";
import { defaultPaint, mixPaint, type PaintValue, paintProblem, wholePaint } from "@foyer/shared";
import type { HouseholdService } from "@foyer/shared/gen/foyer/api/v1/household_pb";
import type { MemberView } from "../member-view";
import { actionIdOf, describeAction } from "./action-answers";
import { type Answers, CallRefusal } from "./answering";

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
    return { paint: paintIn(view) };
  },

  setPaint({ actionId, ...asked }, { actions }) {
    const { strength, edges, colours, variety, grain, rims, blooms } = asked;
    const parts = { strength, edges, colours, variety, grain, rims, blooms };
    const set = Object.entries(parts).filter(([, value]) => value !== undefined);
    if (set.length === 0) throw new CallRefusal(Code.InvalidArgument, "Say what to change.");
    const mixed = (view: MemberView) => ({ ...paintIn(view), ...Object.fromEntries(set) });
    const { action, view } = actions.do(actionIdOf(actionId), (doing) => {
      const paint = mixed(doing.view);
      const problem = paintProblem(paint);
      if (problem) throw new CallRefusal(Code.InvalidArgument, problem);
      doing.make([mixPaint(paint)]);
      return { what: "Changed the paint", about: [] };
    });
    return { ...describeAction(action), paint: paintIn(view) };
  },

  shufflePaint({ actionId }, { actions }) {
    const { action, view } = actions.do(actionIdOf(actionId), (doing) => {
      const paint = paintIn(doing.view);
      doing.make([mixPaint({ ...paint, shuffle: paint.shuffle + 1 })]);
      return { what: "Shuffled the paint", about: [] };
    });
    return { ...describeAction(action), paint: paintIn(view) };
  },
};

function paintIn(view: MemberView): PaintValue {
  const paint = view.read("household")[0]?.paint;
  return paint ? wholePaint(paint) : defaultPaint;
}
