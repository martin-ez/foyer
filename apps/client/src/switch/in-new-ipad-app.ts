import { followSight } from "../documents/frame/sight";
import type { Household } from "../documents/household/household";
import { running } from "../documents/household/running";
import { notSent } from "../documents/not-sent/not-sent";
import { deviceStorageOf } from "../sync/device-storage";
import { askUsualApp } from "./ask-usual-app";
import { keptUsualApp } from "./kept-usual-app";
import { neverSent } from "./never-sent";
import { usualAppFollower } from "./usual-app-follower";

/** While the new app is open on the iPad and the household uses it, lists what the member changed
 *  in today's app and never sent. After the household goes back, today's app still sends that, so
 *  there's nothing to list until it switches again. */
export function followInNewIPadApp(): void {
  const ask = usualAppFollower({
    open: null,
    ask: askUsualApp,
    keep: keptUsualApp.write,
    changeOver: () => {},
  });
  let listed: Household | null = null;
  const list = () => {
    const household = keptUsualApp.read() === "new" ? running.get() : null;
    if (household === listed) return;
    listed = household;
    const unsent = household && deviceStorageOf(household.memberId).unsent;
    notSent.open(unsent ? neverSent(unsent) : null);
  };
  const look = () => ask().then(list);
  let stop = () => {};
  const opened = () => {
    stop();
    stop = running.get()?.connection.online.follow(look) ?? (() => {});
    list();
  };
  running.follow(opened);
  opened();
  followSight((inSight) => {
    if (inSight) look();
  });
  look();
}
