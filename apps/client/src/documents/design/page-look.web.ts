import { useLayoutEffect } from "react";
import type { Design } from "./design";
import { afterMoves } from "./stillness";
import { widths } from "./tokens";

const sheet = document.createElement("style");
const tops: { colour: string }[] = [];
let paper = "";
let isAsked = false;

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
    :focus-visible:not([tabindex="-1"], input) {
      outline: ${lines.focus}px solid ${colours.focus}; outline-offset: ${lines.focus}px;
    }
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
  colourTop();
}

/** Says the colour of what's at the top of the window, once nothing moves, for a phone to give its
 *  status bar. While several views do, the last one counts. For null it's the paper's. */
export function useTopColour(colour: string | null) {
  useLayoutEffect(() => {
    if (colour === null) return;
    const top = { colour };
    tops.push(top);
    colourTopOnceStill();
    return () => {
      tops.splice(tops.indexOf(top), 1);
      colourTopOnceStill();
    };
  }, [colour]);
}

function colourTopOnceStill() {
  if (isAsked) return;
  isAsked = true;
  requestAnimationFrame(() =>
    afterMoves(() => {
      isAsked = false;
      colourTop();
    }),
  );
}

function colourTop() {
  themeColour().content = tops.at(-1)?.colour ?? paper;
}

function themeColour(): HTMLMetaElement {
  const kept = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (kept) return kept;
  const meta = document.createElement("meta");
  meta.name = "theme-color";
  document.head.append(meta);
  return meta;
}
