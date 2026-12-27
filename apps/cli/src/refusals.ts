import type { Refusal } from "./command.ts";

/** That the computer has no connection that works. */
export const notConnected: Refusal = {
  when: "This computer isn't connected, or its connection was removed or unused for 90 days",
  whatToDo: "Connect it with foyer auth login.",
};

/** That the programs connected to Foyer can do no more today. */
export const shareUsedUp: Refusal = {
  when: "The programs connected to Foyer have used up their share of today",
  whatToDo: "Stop, and try again at the time it gives. Until then every try is refused.",
};

/** That nothing the member can see has the id a command was given. */
export const notSeen: Refusal = {
  when: "Nothing has that id, or only someone else sees it",
  whatToDo: "Find it with foyer item search. Nothing tells which of the two it is.",
};

/** That someone is writing where a command would change the words. */
export const beingWritten: Refusal = {
  when: "Someone is writing there now, whom it names, and who may be your own member",
  whatToDo:
    "Leave it to them, and add a line beside it, or try again later: they count as writing until a minute after their last letter. It can still be ticked and moved.",
};

/** That the words a command would change aren't those that were read. */
export const changedSinceRead: Refusal = {
  when: "It doesn't say what --was says",
  whatToDo: "Read what it says now, which the refusal gives, and decide again from there.",
};

/** That something is in an archived space, where nothing can change. */
export const archivedSpace: Refusal = {
  when: "It's in an archived space",
  whatToDo: "Leave it, or bring the space back with foyer space restore if you were asked to.",
};

/** That something is where a command can't change it. */
export const cannotChange: Refusal = {
  when: "It's in an archived space, or part of the Budget",
  whatToDo:
    "Bring the space back with foyer space restore if you were asked to. What's in the Budget changes with foyer budget set, move and delete.",
};

/** That something is the daily puzzle, which no command changes. */
export const dailyPuzzle: Refusal = {
  when: "It's the daily puzzle, which stays as it is",
  whatToDo: "Leave it out. Your member solves it in Foyer, which is what ticks it.",
};

/** That no space the member sees has the name or the id a command was given. */
export const noSpace: Refusal = {
  when: "No space has that name or id, or only someone else sees it",
  whatToDo: "See yours with foyer space list, and the archived ones with --archived.",
};

/** That no open draft has the id a command was given. */
export const noDraft: Refusal = {
  when: "No open draft has that id",
  whatToDo: "See the open ones with foyer budget draft list. One that became the plan is closed.",
};

/** That a date or a time isn't written as one, or that what it changes has none. */
export const badDate: Refusal = {
  when: "A date or a time isn't written as one, or changes a date that isn't there",
  whatToDo: "Write it as foyer help dates says. Something without a date needs --date first.",
};

/** That a place isn't one that something can go in, or beside. */
export const badPlace: Refusal = {
  when: "Nothing you see is called that or has that id, or nothing can go there, as in a line",
  whatToDo: "List the spaces with foyer space list, or find the item with foyer item search.",
};
