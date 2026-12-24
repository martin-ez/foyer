import { followSight } from "../documents/frame/sight";
import type { Household } from "../documents/household/household";
import { running } from "../documents/household/running";
import { notSent } from "../documents/not-sent/not-sent";
import { deviceStorageOf } from "../sync/device-storage";
import { askUsualApp } from "./ask-usual-app";
import { keptUsualApp } from "./kept-usual-app";
import { neverSent } from "./never-sent";
import { usualAppFollower } from "./usual-app-follower";

/** While the household uses the new app, lists what the member changed in today's app on the iPad
 *  and never sent. When it uses today's, that app still sends it, so there's nothing to list, nor in
 *  a trial, since ticking one off would delete it for real. */
export function followInNewIPadApp(): void {
  if (process.env.EXPO_PUBLIC_IPAD_TRIAL) return;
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
