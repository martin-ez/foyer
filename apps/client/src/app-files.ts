import { whenStill } from "./design/stillness";

/** Keeps the web app's files on the device with the service worker deploys export, looking for a new
 *  deploy as the app opens and comes back into sight, and reloads into one that takes over once
 *  it's out of sight, unless someone is typing. Development builds keep nothing. */
export function keepAppFiles(): void {
  if (__DEV__ || !("serviceWorker" in navigator)) return;
  const workers = navigator.serviceWorker;
  let answered = workers.controller !== null;
  let newVersion = false;
  const reloadOutOfSight = () => {
    if (!newVersion || document.visibilityState !== "hidden") return;
    if (!typing()) window.location.reload();
  };
  workers.addEventListener("controllerchange", () => {
    newVersion ||= answered;
    answered = true;
    reloadOutOfSight();
  });
  document.addEventListener("visibilitychange", reloadOutOfSight);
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
