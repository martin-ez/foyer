import type { Household } from "../documents/household/household";
import { running } from "../documents/household/running";
import { notSent } from "../documents/not-sent/not-sent";
import { unsentChangesOf } from "../sync/browser-unsent-changes";
import { askUsualApp } from "./ask-usual-app";
import { keptUsualApp } from "./kept-usual-app";
import { neverSent } from "./never-sent";
import { usualAppFollower } from "./usual-app-follower";

const typedWordsTake = 1000;
const longestWait = 10_000;

/** While the new app is open, finds out when the household has gone back to today's, and when it's
 *  open at Foyer's usual address, opens that instead. There, it also lists what the member changed
 *  in today's app and never sent. */
export function followInNewApp({ isUsual }: { isUsual: boolean }): void {
  const look = usualAppFollower({
    open: isUsual ? "new" : null,
    ask: askUsualApp,
    keep: keptUsualApp.write,
    changeOver: () => onceSent(running.get(), () => window.location.replace("/")),
  });
  let stop = () => {};
  const opened = () => {
    stop();
    const household = running.get();
    stop = household?.connection.online.follow(look) ?? (() => {});
    if (!isUsual) return;
    const unsent = household && unsentChangesOf(household.memberId);
    notSent.open(unsent ? neverSent(unsent) : null);
  };
  running.follow(opened);
  opened();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") look();
  });
  look();
}

function onceSent(household: Household | null, leave: () => void): void {
  let left = false;
  const goNow = () => {
    if (left) return;
    left = true;
    leave();
  };
  const look = () => {
    if (!household || household.connection.waiting.get().count === 0) goNow();
  };
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  setTimeout(() => {
    household?.connection.waiting.follow(look);
    look();
  }, typedWordsTake);
  setTimeout(goNow, longestWait);
}
