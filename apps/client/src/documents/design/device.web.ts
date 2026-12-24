import { useSyncExternalStore } from "react";

const standardSize = 16;
const standardSizeOnApple = 17;
const smallest = 0.8;
const largest = 2;

/** What the design follows of the device: how many times larger than usual the person has text set,
 *  from 0.8 to 2, and how much of the screen's `top` and `bottom` the device keeps for itself. */
export type Device = { textScale: number; top: number; bottom: number };

let device: Device | null = null;
let probe: HTMLElement | null = null;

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
  // A phone can say what it keeps of the screen only after the page opened, without a resize.
  const resized = new ResizeObserver(look);
  resized.observe(probeOfDevice(), { box: "border-box" });
  window.addEventListener("resize", look);
  document.addEventListener("visibilitychange", look);
  return () => {
    resized.disconnect();
    window.removeEventListener("resize", look);
    document.removeEventListener("visibilitychange", look);
  };
}

/** An element out of sight whose size changes with everything `measured` reads from it. */
function probeOfDevice(): HTMLElement {
  if (probe) return probe;
  probe = document.createElement("div");
  probe.style.cssText = `position: absolute; top: 0; left: 0;
    visibility: hidden; pointer-events: none;
    width: calc(100px * env(preferred-text-scale, 1)); height: 1em;
    padding-top: env(safe-area-inset-top, 0px); padding-bottom: env(safe-area-inset-bottom, 0px)`;
  probe.style.font = onAppleTouchScreen() ? "-apple-system-body" : "medium sans-serif";
  document.body.append(probe);
  return probe;
}

function measured(): Device {
  const { fontSize, width, paddingTop, paddingBottom } = getComputedStyle(probeOfDevice());
  const usual = onAppleTouchScreen() ? standardSizeOnApple : standardSize;
  const scale = (Number.parseFloat(fontSize) / usual) * (Number.parseFloat(width) / 100 || 1);
  return {
    textScale: Number.isFinite(scale)
      ? Math.min(largest, Math.max(smallest, Math.round(scale * 100) / 100))
      : 1,
    top: Number.parseFloat(paddingTop) || 0,
    bottom: Number.parseFloat(paddingBottom) || 0,
  };
}

function onAppleTouchScreen(): boolean {
  return navigator.maxTouchPoints > 1 && CSS.supports("font", "-apple-system-body");
}
