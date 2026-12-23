import { useEffect, useRef, useState } from "react";
import { openBrowserSocket, uploadFromBrowser } from "./browser-household";
import { browserStorage } from "./browser-storage";
import { Sync, type SyncOptions } from "./sync";

/** What a browser's sync tells of. */
export type SyncListeners = Pick<
  Required<SyncOptions>,
  "onEnded" | "onRefused" | "onPictureRefused" | "onGone"
>;

/** A member's household on this browser, in step while the calling component shows. Tells the latest
 *  `listeners` what happens, such as that their session ended. */
export function useSync(memberId: string, listeners: Partial<SyncListeners>): Sync {
  const latest = useRef(listeners);
  latest.current = listeners;
  const [sync] = useState(
    () =>
      new Sync({
        memberId,
        storage: browserStorage(memberId),
        openSocket: openBrowserSocket,
        uploadPicture: uploadFromBrowser,
        onEnded: () => latest.current.onEnded?.(),
        onRefused: (refused) => latest.current.onRefused?.(refused),
        onPictureRefused: (why) => latest.current.onPictureRefused?.(why),
        onGone: (...gone) => latest.current.onGone?.(...gone),
      }),
  );
  useEffect(() => {
    sync.start();
    const online = () => sync.tryNow();
    const sight = () => sync.setInSight(document.visibilityState === "visible");
    const hide = () => sync.setInSight(false);
    window.addEventListener("online", online);
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", sight);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", sight);
      sync.stop();
    };
  }, [sync]);
  return sync;
}
