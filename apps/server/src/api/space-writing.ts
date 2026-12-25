import { Code } from "@connectrpc/connect";
import {
  change,
  changeIcon,
  defaultSpaceColour,
  hasTime,
  iconProblem,
  isSpaceColour,
  lastDayOf,
  newId,
  orderSpace,
  sharingPath,
  spaceColours,
  spaceNameProblem,
} from "@foyer/shared";
import type { SpaceService, SpaceServiceSetRequest } from "@foyer/shared/gen/foyer/api/v1/space_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import type { Doing, Done } from "../connection-actions";
import type { MemberView } from "../member-view";
import { actionIdOf, describeAction } from "./action-answers";
import { type Answers, CallRefusal } from "./answering";
import { colourOf, describeItem, titleOf } from "./describing";
import { spaceWith } from "./finding";
import { quoted } from "./naming";

type Writing = Omit<Answers<typeof SpaceService>, "list" | "get">;

/** How the household answers the calls of `SpaceService` that change something. */
export const spaceWriting: Writing = {
  add(asked, { actions }) {
    const name = nameAsked(asked.name);
    checkIcon(asked.icon);
    if (asked.colour !== "") checkColour(asked.colour);
    const done = actions.do(actionIdOf(asked.actionId), (doing) => {
      const { spaces, budget } = doing.view;
      const used = [...spaces, budget].map(({ space }) => (space ? colourOf(space) : ""));
      const colour = asked.colour || defaultSpaceColour(used);
      const spaceId = newId();
      doing.make([change({ case: "spaceCreate", value: { spaceId, name, colour } })]);
      if (asked.icon !== "") doing.make([changeIcon(spaceId, asked.icon)]);
      const made = doing.view.item(spaceId) as Item;
      return { what: `Made the space ${quoted(titleOf(made))}`, about: [spaceId] };
    });
    return withSpace(done);
  },

  set(asked, { actions }) {
    const { name, colour, icon, showDone } = asked;
    if ([name, colour, icon, showDone].every((each) => each === undefined)) {
      throw new CallRefusal(Code.InvalidArgument, "Say what to change.");
    }
    const title = name === undefined ? undefined : nameAsked(name);
    if (colour !== undefined) checkColour(colour);
    if (icon !== undefined) checkIcon(icon);
    const done = actions.do(actionIdOf(asked.actionId), (doing) => {
      const space = spaceWith(doing.view, asked.space);
      const was = quoted(titleOf(space));
      setSpace(doing, space, asked, title);
      const onlyName = [colour, icon, showDone].every((each) => each === undefined);
      const what =
        title !== undefined && onlyName
          ? `Renamed the space ${was} to ${quoted(title)}`
          : `Changed the space ${was}`;
      return { what, about: [space.id] };
    });
    return withSpace(done);
  },

  move({ actionId, space: asked, beside }, { actions }) {
    if (beside.case === undefined) {
      throw new CallRefusal(Code.InvalidArgument, "Say which space to put it beside.");
    }
    const { action, view } = actions.do(actionIdOf(actionId), (doing) => {
      const { view } = doing;
      const space = ordinary(spaceWith(view, asked));
      const other = ordinary(spaceWith(view, beside.value));
      const name = quoted(titleOf(space));
      if (space.id === other.id) {
        throw new CallRefusal(Code.InvalidArgument, `${name} can't go beside itself.`);
      }
      const made = view.everySpace.filter(isOrdinary);
      const others = made.filter(({ id }) => id !== space.id);
      const above = others[others.findIndex(({ id }) => id === other.id) - 1];
      const after = beside.case === "after" ? other.id : (above?.id ?? null);
      doing.make(orderSpace(made, view.read("spacePosition"), space.id, after));
      const what = `Moved the space ${name} ${beside.case} ${quoted(titleOf(other))}`;
      return { what, about: [space.id] };
    });
    return {
      ...describeAction(action),
      spaces: view.spaces.map((space) => describeItem(view, space)),
    };
  },

  requestShare({ space: asked }, { view, origin }) {
    const space = ordinary(spaceWith(view, asked));
    const name = quoted(titleOf(space));
    if (space.space?.shared) {
      throw new CallRefusal(Code.FailedPrecondition, `Everyone sees ${name} already.`);
    }
    if (space.space?.archived) {
      throw new CallRefusal(Code.FailedPrecondition, `${name} is archived. Restore it first.`);
    }
    return { space: describeItem(view, space), address: `${origin}${sharingPath(space.id)}` };
  },

  archive({ actionId, space: asked }, { actions }) {
    const done = actions.do(actionIdOf(actionId), (doing) => setArchived(doing, asked, true));
    const [space] = spacesOf(done);
    const leftGoogle = done.action !== null && space !== undefined && leaves(done.view, space);
    return { ...withSpace(done), leftGoogle };
  },

  restore({ actionId, space: asked }, { actions }) {
    return withSpace(actions.do(actionIdOf(actionId), (doing) => setArchived(doing, asked, false)));
  },
};

function setSpace(
  doing: Doing,
  { id, title: was, icon, space }: Item,
  asked: SpaceServiceSetRequest,
  title: string | undefined,
): void {
  const { colour, icon: wanted, showDone } = asked;
  if (title !== undefined && title !== was) {
    doing.make([change({ case: "itemSetTitle", value: { itemId: id, title } })]);
  }
  if (colour !== undefined && space && colour !== colourOf(space)) {
    doing.make([change({ case: "spaceSetColour", value: { spaceId: id, colour } })]);
  }
  if (wanted !== undefined && wanted !== icon) doing.make([changeIcon(id, wanted)]);
  if (showDone !== undefined && showDone !== space?.showDone) {
    doing.make([change({ case: "spaceSetShowDone", value: { spaceId: id, showDone } })]);
  }
}

function setArchived(doing: Doing, asked: string, archived: boolean) {
  const found = spaceWith(doing.view, asked);
  if (found.space?.archived !== archived) {
    const value = { spaceId: found.id, archived };
    doing.make([change({ case: "spaceSetArchived", value })]);
  }
  const what = `${archived ? "Archived" : "Restored"} the space ${quoted(titleOf(found))}`;
  return { what, about: [found.id] };
}

function leaves(view: MemberView, { id }: Item): boolean {
  if (view.read("googleConnection").length === 0) return false;
  const dated = view.read("item", "items.space_id = ?2 AND items.starts != ''", id);
  return dated.some((item) => {
    const when = view.currentOf(item)?.when;
    return when !== undefined && hasTime(when) && lastDayOf(when) >= view.clock.today;
  });
}

function nameAsked(asked: string): string {
  const name = asked.trim();
  const problem = /[\n\r]/.test(name) ? "A space's name is one line." : spaceNameProblem(name);
  if (problem) throw new CallRefusal(Code.InvalidArgument, problem);
  return name;
}

function checkColour(colour: string): void {
  if (isSpaceColour(colour)) return;
  const all = `${spaceColours.slice(0, -1).join(", ")} and ${spaceColours.at(-1)}`;
  throw new CallRefusal(
    Code.InvalidArgument,
    `“${colour}” isn't one of Foyer's colours, which are ${all}.`,
  );
}

function checkIcon(icon: string): void {
  const problem = iconProblem(icon);
  if (problem) throw new CallRefusal(Code.InvalidArgument, problem);
}

function isOrdinary({ space }: Item): boolean {
  return space?.kind === SpaceKind.ORDINARY;
}

function ordinary(space: Item): Item {
  if (isOrdinary(space)) return space;
  throw new CallRefusal(
    Code.FailedPrecondition,
    `The ${titleOf(space)} is always there, in a place of its own, and seen by ${
      space.space?.kind === SpaceKind.INBOX ? "only you" : "everyone"
    }.`,
  );
}

function spacesOf({ about, view }: Done): Item[] {
  return about.flatMap((id) => view.item(id) ?? []);
}

function withSpace(done: Done) {
  const [space] = spacesOf(done);
  return {
    ...describeAction(done.action),
    ...(space ? { space: describeItem(done.view, space) } : {}),
  };
}
