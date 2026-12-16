import { whenStill } from "../design/stillness";
import type { FailedFileCheck } from "./app-files";
import { reloadHeld, whenReloadFreed } from "./reload-holds";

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

/** Keeps the app's files on the device with the service worker deploys export, looking for a new
 *  deploy as the app opens and comes back into sight, and reloads into one that takes over once
 *  it's out of sight, when nothing holds the reload. Development builds keep nothing. */
export function keepAppFiles(): void {
  if (__DEV__ || !("serviceWorker" in navigator)) return;
  const workers = navigator.serviceWorker;
  let answered = workers.controller !== null;
  let newVersion = false;
  const reloadOutOfSight = () => {
    if (!newVersion || document.visibilityState !== "hidden") return;
    if (!reloadHeld() && !typing()) window.location.reload();
  };
  workers.addEventListener("controllerchange", () => {
    newVersion ||= answered;
    answered = true;
    reloadOutOfSight();
  });
  document.addEventListener("visibilitychange", reloadOutOfSight);
  whenReloadFreed(reloadOutOfSight);
  whenStill(async () => {
    const registration = await workers.register("/sw.js").catch(() => null);
    if (!registration) return;
    const lookForDeploy = () => registration.update().catch(() => {});
    lookForDeploy();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") lookForDeploy();
    });
    if (installed()) navigator.storage?.persist?.().catch(() => false);
  });
}

function typing(): boolean {
  const field = document.activeElement as HTMLElement | null;
  return field?.isContentEditable === true || ["INPUT", "TEXTAREA"].includes(field?.tagName ?? "");
}

function installed(): boolean {
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches;
  return standalone === true || Reflect.get(navigator, "standalone") === true;
}

function reloadedFor(): string | null {
  try {
    return sessionStorage.getItem(reloadedForKey);
  } catch {
    return null;
  }
}
