import { whenStill } from "../design/stillness";
import type { FailedFileCheck } from "./app-files";

const reloadedForKey = "reloaded-for-file";

/** The address of the app's file that didn't load, when `error` is a failed load of one, such as
 *  a view's file that a deploy has replaced since this tab opened; otherwise null. */
export function fileThatFailedToLoad(error: unknown): string | null {
  if (!(error instanceof Error) || error.name !== "AsyncRequireError") return null;
  const file: unknown = Reflect.get(error, "request");
  return typeof file === "string" && file !== "" ? file : null;
}

/** Asks the server for a file that didn't load. If it answers, a reload gets the app's current
 *  files, unless this tab already reloaded for the same file and it's still missing. */
export async function checkFailedFile(file: string): Promise<FailedFileCheck> {
  const answered = await fetch(file, { method: "HEAD", cache: "no-store" }).then(
    () => true,
    () => false,
  );
  if (!answered) return "offline";
  return reloadedFor() === file ? "missing" : "reload";
}

/** Reloads the app for a file that didn't load, remembering it so the tab never reloads for it
 *  twice. Returns false, without reloading, when the browser can't remember it. */
export function reloadForFile(file: string): boolean {
  try {
    sessionStorage.setItem(reloadedForKey, file);
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

/** True in the web app, which can reload itself. */
export const canReloadApp = true;

/** Reloads the app at once, without waiting for unsaved changes. */
export function reloadApp(): void {
  window.location.reload();
}

/** Keeps the app's files on the device, with the service worker that deploys export as `sw.js`,
 *  once the page is still. The next open then comes from them, without waiting on the network.
 *  Looks for a new deploy now and each time the app comes back into sight, so that the next open
 *  has it. Development builds keep nothing. */
export function keepAppFiles(): void {
  if (__DEV__ || !("serviceWorker" in navigator)) return;
  whenStill(async () => {
    const registration = await navigator.serviceWorker.register("/sw.js").catch(() => null);
    if (!registration) return;
    const lookForDeploy = () => registration.update().catch(() => {});
    lookForDeploy();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") lookForDeploy();
    });
  });
}

function reloadedFor(): string | null {
  try {
    return sessionStorage.getItem(reloadedForKey);
  } catch {
    return null;
  }
}
