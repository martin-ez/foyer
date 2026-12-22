import type { Design } from "./design";

const sheet = document.createElement("style");

/** Gives the page around Foyer's own views the look of the design: the desk's colour behind them,
 *  the browser's own parts in the light or the dark, and a ring around what the keyboard is on. */
export function lookOfPage({ colours, dark, lines }: Pick<Design, "colours" | "dark" | "lines">) {
  sheet.textContent = `
    :root { color-scheme: ${dark ? "dark" : "light"}; }
    html, body { background-color: ${colours.desk}; }
    * { -webkit-tap-highlight-color: transparent; }
    :focus { outline: none; }
    :focus-visible:not([tabindex="-1"], input) {
      outline: ${lines.focus}px solid ${colours.focus}; outline-offset: ${lines.focus}px;
    }
  `;
  if (!sheet.isConnected) document.head.append(sheet);
  themeColour().content = colours.paper;
}

function themeColour(): HTMLMetaElement {
  const kept = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (kept) return kept;
  const meta = document.createElement("meta");
  meta.name = "theme-color";
  document.head.append(meta);
  return meta;
}
