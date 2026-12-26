import { useEffect, useRef, useState } from "react";
import { followNetwork, isOnNetwork } from "../frame/network";
import { followSight, isInSight } from "../frame/sight";
import { wholePage } from "../frame/whole-page";
import { deviceStorage, openSocket, uploadPicture } from "./on-device";
import { Sync, type SyncOptions } from "./sync";

/** What a device's sync tells of. */
export type SyncListeners = Pick<
  Required<SyncOptions>,
  "onEnded" | "onRefused" | "onPictureRefused" | "onGone"
>;

/** A member's household on this device, in step while the calling component shows. Tells the latest
 *  `listeners` what happens, such as that their session ended. */
export function useSync(memberId: string, listeners: Partial<SyncListeners>): Sync {
  const latest = useRef(listeners);
  latest.current = listeners;
  const [sync] = useState(
    () =>
      new Sync({
        memberId,
        storage: deviceStorage(memberId),
        openSocket,
        uploadPicture,
        onEnded: () => latest.current.onEnded?.(),
        onRefused: (refused) => latest.current.onRefused?.(refused),
        onPictureRefused: (why) => latest.current.onPictureRefused?.(why),
        onGone: (...gone) => latest.current.onGone?.(...gone),
      }),
  );
  useEffect(() => {
    sync.start();
    const hide = () => sync.setInSight(false);
    if (!isInSight()) hide();
    const leaveSight = followSight((inSight) => {
      sync.setInSight(inSight);
      if (inSight && !isOnNetwork()) sync.breakOff();
    });
    const leaveNetwork = followNetwork((isOnline) => {
      if (isOnline) sync.tryNow();
      else sync.breakOff();
    });
    const page = wholePage();
    page?.addEventListener("pagehide", hide);
    return () => {
      page?.removeEventListener("pagehide", hide);
      leaveNetwork();
      leaveSight();
      sync.stop();
    };
  }, [sync]);
  return sync;
}
