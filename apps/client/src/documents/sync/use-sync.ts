import { useEffect, useRef, useState } from "react";
import { followSight } from "../frame/sight";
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
    const online = () => sync.tryNow();
    const offline = () => sync.breakOff();
    const hide = () => sync.setInSight(false);
    const stop = followSight((inSight) => sync.setInSight(inSight));
    const page = wholePage();
    page?.addEventListener("online", online);
    page?.addEventListener("offline", offline);
    page?.addEventListener("pagehide", hide);
    return () => {
      page?.removeEventListener("online", online);
      page?.removeEventListener("offline", offline);
      page?.removeEventListener("pagehide", hide);
      stop();
      sync.stop();
    };
  }, [sync]);
  return sync;
}
