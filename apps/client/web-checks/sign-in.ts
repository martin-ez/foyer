import type { Page } from "@playwright/test";

/** The member the checks sign in as, unless a check needs another. */
export const member = "you@example.com";

/** A second member, for checks that need two people in the household. */
export const housemate = "housemate@example.com";

/** Members only the Google Calendar checks sign in as, one for each viewport, so connecting
 *  Google Calendar and adding events never changes what another check sees. */
export const googleCalendarMembers: Readonly<Record<string, string>> = {
  ipad: "calendar.ipad@example.com",
  phone: "calendar.phone@example.com",
};

/** Members only the check of events under tasks signs in as, one for each viewport, since it
 *  connects Google Calendar to add an event. */
export const eventNestingMembers: Readonly<Record<string, string>> = {
  ipad: "nesting.ipad@example.com",
  phone: "nesting.phone@example.com",
};

/** Members only the check of repeating events signs in as, one for each viewport, since a series
 *  adds an event on each of its days. */
export const repeatingEventMembers: Readonly<Record<string, string>> = {
  ipad: "series.ipad@example.com",
  phone: "series.phone@example.com",
};

/** Members only the check of archived spaces' events signs in as, one for each viewport, since it
 *  connects Google Calendar and archives their Personal space. */
export const archivedEventMembers: Readonly<Record<string, string>> = {
  ipad: "archive.ipad@example.com",
  phone: "archive.phone@example.com",
};

/** Members only the check of today's events on Today signs in as, one for each viewport, since it
 *  connects Google Calendar to add an event. */
export const todayMembers: Readonly<Record<string, string>> = {
  ipad: "today.ipad@example.com",
  phone: "today.phone@example.com",
};

/** Members only the Notebook's checks sign in as, one for each viewport, so the notes they make
 *  never show among another check's recent notes. */
export const notebookMembers: Readonly<Record<string, string>> = {
  ipad: "notebook.ipad@example.com",
  phone: "notebook.phone@example.com",
};

/** Members only the check of turning tasks into notes and events signs in as, one for each
 *  viewport, since it connects Google Calendar and turns tasks in their Inbox. */
export const turningMembers: Readonly<Record<string, string>> = {
  ipad: "turning.ipad@example.com",
  phone: "turning.phone@example.com",
};

/** Members only the check of a member leaving the household signs in as, one for each viewport:
 *  those who leave, and are refused from then on, and those who stay. */
export const leavingMembers: Readonly<Record<string, string>> = {
  ipad: "leaving.ipad@example.com",
  phone: "leaving.phone@example.com",
};
export const stayingMembers: Readonly<Record<string, string>> = {
  ipad: "staying.ipad@example.com",
  phone: "staying.phone@example.com",
};

/** Members only the check of the cards signs in as, one for each viewport, since it connects
 *  Google Calendar and counts what's in their Inbox. */
export const cardsMembers: Readonly<Record<string, string>> = {
  ipad: "cards.ipad@example.com",
  phone: "cards.phone@example.com",
};

/** Members only the checks of the view of all the cards sign in as, one for each viewport, so
 *  their row holds only the spaces those checks make. */
export const allCardsMembers: Readonly<Record<string, string>> = {
  ipad: "all-cards.ipad@example.com",
  phone: "all-cards.phone@example.com",
};

/** Members only the check of how stickers look signs in as, one for each viewport, since it
 *  connects Google Calendar to add an event. */
export const stickerMembers: Readonly<Record<string, string>> = {
  ipad: "stickers.ipad@example.com",
  phone: "stickers.phone@example.com",
};

/** Members only the check of the Inbox signs in as, one for each viewport, so their Inbox holds
 *  only what that check puts in it. */
export const inboxMembers: Readonly<Record<string, string>> = {
  ipad: "inbox.ipad@example.com",
  phone: "inbox.phone@example.com",
};

/** Members only the checks of moving tasks to spaces sign in as, one for each viewport, so a day's
 *  list holds only their tasks, and since one connects Google Calendar to add an event. */
export const movingMembers: Readonly<Record<string, string>> = {
  ipad: "moving.ipad@example.com",
  phone: "moving.phone@example.com",
};

/** Members only the checks of capturing notes and events sign in as, one for each viewport, since
 *  one connects Google Calendar to add an event, and the other adds notes to their Inbox. */
export const captureMembers: Readonly<Record<string, string>> = {
  ipad: "capture.ipad@example.com",
  phone: "capture.phone@example.com",
};

/** Everyone the checks' backend lets in, in place of `HOUSEHOLD_MEMBERS` in `.dev.vars`. */
export const checksHouseholdMembers = [
  member,
  housemate,
  ...Object.values(googleCalendarMembers),
  ...Object.values(eventNestingMembers),
  ...Object.values(repeatingEventMembers),
  ...Object.values(archivedEventMembers),
  ...Object.values(todayMembers),
  ...Object.values(notebookMembers),
  ...Object.values(turningMembers),
  ...Object.values(leavingMembers),
  ...Object.values(stayingMembers),
  ...Object.values(cardsMembers),
  ...Object.values(allCardsMembers),
  ...Object.values(stickerMembers),
  ...Object.values(inboxMembers),
  ...Object.values(movingMembers),
  ...Object.values(captureMembers),
];

/** Signs in to the checks' backend without Google, as `email`, which returns to the web app. */
export async function signIn(page: Page, email = member) {
  await page.goto(`/auth/dev?email=${encodeURIComponent(email)}`);
}
