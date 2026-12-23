import { useSyncExternalStore } from "react";

const standardSize = 16;
const standardSizeOnApple = 17;
const smallest = 0.8;
const largest = 2;

/** What the design follows of the device: how many times larger than usual the person has text set,
 *  from 0.8 to 2, and how much of the screen's `top` and `bottom` the device keeps for itself. */
export type Device = { textScale: number; top: number; bottom: number };

let device: Device | null = null;

/** The device Foyer runs on, followed as it changes. */
export function useDevice(): Device {
  return useSyncExternalStore(followDevice, thisDevice);
}

function thisDevice(): Device {
  device ??= measured();
  return device;
}

function followDevice(changed: () => void): () => void {
  const look = () => {
    if (document.visibilityState === "hidden") return;
    const now = measured();
    if (JSON.stringify(now) === JSON.stringify(device)) return;
    device = now;
    changed();
  };
  window.addEventListener("resize", look);
  document.addEventListener("visibilitychange", look);
  return () => {
    window.removeEventListener("resize", look);
    document.removeEventListener("visibilitychange", look);
  };
}

function measured(): Device {
  const probe = document.createElement("div");
  probe.style.cssText = `position: absolute; visibility: hidden;
    width: calc(100px * env(preferred-text-scale, 1));
    margin-top: env(safe-area-inset-top, 0px); margin-bottom: env(safe-area-inset-bottom, 0px)`;
  probe.style.font = onAppleTouchScreen() ? "-apple-system-body" : "medium sans-serif";
  document.body.append(probe);
  const { fontSize, width, marginTop, marginBottom } = getComputedStyle(probe);
  probe.remove();
  const usual = onAppleTouchScreen() ? standardSizeOnApple : standardSize;
  const scale = (Number.parseFloat(fontSize) / usual) * (Number.parseFloat(width) / 100 || 1);
  return {
    textScale: Number.isFinite(scale)
      ? Math.min(largest, Math.max(smallest, Math.round(scale * 100) / 100))
      : 1,
    top: Number.parseFloat(marginTop) || 0,
    bottom: Number.parseFloat(marginBottom) || 0,
  };
}

function onAppleTouchScreen(): boolean {
  return navigator.maxTouchPoints > 1 && CSS.supports("font", "-apple-system-body");
}

/** Whether someone points with a mouse or a trackpad, rather than a finger. */
export function hasMouse(): boolean {
  return matchMedia("(hover: hover) and (pointer: fine)").matches;
}
