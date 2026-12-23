import { deviceName } from "./device-name";

/** What to call the device this browser runs on. */
export function thisDevice(): string {
  return deviceName({
    touch: window.matchMedia("(pointer: coarse)").matches,
    apple: /Mac|iPad|iPhone/.test(navigator.userAgent),
    shorterSide: Math.min(window.screen.width, window.screen.height),
  });
}
