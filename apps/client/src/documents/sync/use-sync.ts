import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { openBrowserSocket, uploadFromBrowser } from "./browser-household";
import { browserStorage } from "./browser-storage";
import { Sync, type SyncState } from "./sync";

/** A member's household on this browser, in step while the calling component shows. Calls `onEnded`
 *  once their session ends, or someone else signs in. */
export function useSync(memberId: string, onEnded: () => void): { sync: Sync; state: SyncState } {
  const ended = useRef(onEnded);
  ended.current = onEnded;
  const [sync] = useState(
    () =>
      new Sync({
        memberId,
        storage: browserStorage(memberId),
        openSocket: openBrowserSocket,
        uploadPicture: uploadFromBrowser,
        onEnded: () => ended.current(),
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
  const subscribe = useCallback((listener: () => void) => sync.subscribe(listener), [sync]);
  return { sync, state: useSyncExternalStore(subscribe, () => sync.state) };
}
