import { deleteDatabaseAsync } from "expo-sqlite";
import { whenStill } from "./design/stillness";
import { running } from "./household/running";

/** Deletes what the paper app, which Foyer was before, kept on this iPad: a database for each member
 *  who signed in, named after them, once their household is open and says who they are. An app that
 *  tries a preview leaves them, since they aren't its own. */
export function forgetPaperApp(): void {
  if (process.env.EXPO_PUBLIC_IPAD_TRIAL) return;
  let stop = () => {};
  const opened = () => {
    stop();
    const household = running.get();
    if (!household) return;
    const look = () => {
      if (!household.complete.get()) return;
      stop();
      stop = whenStill(() => {
        const { member } = household.view.get().rows;
        for (const id of new Set([household.memberId, ...member.keys()])) {
          deleteDatabaseAsync(`household-${id}.db`).catch(() => {});
        }
      });
    };
    stop = household.complete.follow(look);
    look();
  };
  running.follow(opened);
  opened();
}
