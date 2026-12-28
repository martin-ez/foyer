import { useLayoutEffect } from "react";
import { mixed } from "./colours";
import { curveAt } from "./curve";
import type { Design } from "./design";
import { movesAreInstant } from "./reduced-motion";
import { isMoving } from "./stillness";
import { paces, widths } from "./tokens";

const sheet = document.createElement("style");
const tops: { colour: string }[] = [];
let paper = "";
let nextFrame: number | null = null;

const groove = `
  height: var(--groove); border-radius: var(--groove);
  background: linear-gradient(
    to right,
    var(--fill) calc(var(--knob) / 2 + (100% - var(--knob)) * var(--filled)),
    var(--empty) 0
  );
`;
const knob = `
  box-sizing: border-box; width: var(--knob); height: var(--knob);
  border: 0; border-radius: 50%; background: var(--fill);
`;
const sliders = `
  input[type="range"] {
    -webkit-appearance: none; appearance: none;
    display: block; width: 100%; min-width: 0; height: 30px; margin: 0;
    background: none; cursor: pointer; touch-action: pan-y;
  }
  input[type="range"]::-webkit-slider-runnable-track { ${groove} }
  input[type="range"]::-moz-range-track { ${groove} }
  input[type="range"]::-webkit-slider-thumb {
    -webkit-appearance: none; ${knob}
    margin-top: calc((var(--groove) - var(--knob)) / 2);
  }
  input[type="range"]::-moz-range-thumb { ${knob} }
`;

/** Gives the page around Foyer's own views the look of the design: the colour of what's at the
 *  window's edges, the browser's own parts in the light or the dark, sliders among them, a ring
 *  around what the keyboard is on, and a tint over words someone selects. */
export function lookOfPage({ colours, dark, lines }: Pick<Design, "colours" | "dark" | "lines">) {
  sheet.textContent = `
    :root { color-scheme: ${dark ? "dark" : "light"}; }
    html, body { background-color: ${colours.paper}; }
    @media (min-width: ${widths.two}px) { html, body { background-color: ${colours.desk}; } }
    * { -webkit-tap-highlight-color: transparent; }
    ::selection { background-color: color-mix(in srgb, ${colours.focus} 26%, transparent); }
    :focus { outline: none; }
    :focus-visible:not([tabindex="-1"], input), :focus-visible > [data-ringed] {
      outline: ${lines.focus}px solid ${colours.focus}; outline-offset: ${lines.focus}px;
    }
    :focus-visible > [data-ringed="close"] { outline-offset: 0; }
    :focus-visible[data-ringed="within"], :focus-visible > [data-ringed="within"] {
      outline-offset: -${lines.focus + 1}px;
    }
    :focus-visible:has(> [data-ringed]) { outline: none; }
    ${sliders}
    input[type="range"]:focus-visible::-webkit-slider-thumb {
      outline: ${lines.focus}px solid ${colours.focus}; outline-offset: ${lines.focus}px;
    }
    input[type="range"]:focus-visible::-moz-range-thumb {
      outline: ${lines.focus}px solid ${colours.focus}; outline-offset: ${lines.focus}px;
    }
  `;
  if (!sheet.isConnected) document.head.append(sheet);
  paper = colours.paper;
  colourTop(topNow());
}

/** Says the colour of what's at the top of the window, for a phone to give its status bar: at once,
 *  or, while a page comes or goes, fading along with it. While several views do, the last one
 *  counts. For null it's the paper's. */
export function useTopColour(colour: string | null) {
  useLayoutEffect(() => {
    if (colour === null) return;
    const top = { colour };
    tops.push(top);
    followTop();
    return () => {
      tops.splice(tops.indexOf(top), 1);
      followTop();
    };
  }, [colour]);
}

function topNow(): string {
  return tops.at(-1)?.colour ?? paper;
}

function followTop() {
  inNextFrame(() => {
    if (isMoving() && !movesAreInstant()) fadeTopAfterThisFrame(themeColour().content, topNow());
    else colourTop(topNow());
  });
}

function fadeTopAfterThisFrame(from: string, to: string) {
  if (from === to) return;
  const { curve, duration } = paces.top;
  let started: number | null = null;
  const step = () => {
    started ??= performance.now();
    const share = (performance.now() - started) / duration;
    if (share >= 1) return colourTop(to);
    themeColour().content = mixed(from, to, curveAt(curve, share));
    inNextFrame(step);
  };
  inNextFrame(step);
}

function colourTop(colour: string) {
  if (nextFrame !== null) cancelAnimationFrame(nextFrame);
  nextFrame = null;
  themeColour().content = colour;
}

function inNextFrame(work: () => void) {
  if (nextFrame !== null) cancelAnimationFrame(nextFrame);
  nextFrame = requestAnimationFrame(() => {
    nextFrame = null;
    work();
  });
}

function themeColour(): HTMLMetaElement {
  const kept = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (kept) return kept;
  const meta = document.createElement("meta");
  meta.name = "theme-color";
  document.head.append(meta);
  return meta;
}
