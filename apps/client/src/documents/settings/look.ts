import { Store } from "../frame/store";
import { wholePage } from "../frame/whole-page";

/** Whether Foyer is light or dark: as the device is, or always one of them. */
export type Look = "device" | "light" | "dark";

const key = "foyer-look";

/** How Foyer looks on this browser, whoever is signed in. */
export const look = new Store<Look>(kept());

wholePage()?.addEventListener("storage", (event) => {
  if (event.key === key) look.set(kept());
});

/** Changes how Foyer looks on this browser, and keeps it so. */
export function chooseLook(chosen: Look) {
  look.set(chosen);
  try {
    localStorage.setItem(key, chosen);
  } catch {}
}

/** Whether `chosen` is dark, on a device that's dark or not. */
export function isDark(chosen: Look, deviceIsDark: boolean): boolean {
  return chosen === "device" ? deviceIsDark : chosen === "dark";
}

function kept(): Look {
  try {
    const value = localStorage.getItem(key);
    return value === "light" || value === "dark" ? value : "device";
  } catch {
    return "device";
  }
}
