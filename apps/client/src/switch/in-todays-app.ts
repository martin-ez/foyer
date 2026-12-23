import { whenFrozen } from "../shell/frozen";
import { reloadHeld, whenReloadFreed } from "../shell/reload-holds";
import { askUsualApp } from "./ask-usual-app";
import { keptUsualApp } from "./kept-usual-app";
import { usualAppFollower } from "./usual-app-follower";

/** While today's app is open, finds out when the household has switched to the new one, and opens
 *  that at the same address. */
export function followInTodaysApp(): void {
  const look = usualAppFollower({
    open: "todays",
    ask: askUsualApp,
    keep: keptUsualApp.write,
    changeOver: () => onceNothingIsLost(() => window.location.reload()),
  });
  whenFrozen(look);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") look();
  });
  look();
}

function onceNothingIsLost(leave: () => void): void {
  let left = false;
  const look = () => {
    if (left || reloadHeld() || isTyping()) return;
    left = true;
    leave();
  };
  whenReloadFreed(look);
  document.addEventListener("focusout", () => setTimeout(look));
  look();
}

function isTyping(): boolean {
  const at = document.activeElement;
  return at instanceof HTMLElement && (at.isContentEditable || at.matches("input, textarea"));
}
