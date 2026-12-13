import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { colours } from "../src/design/tokens";

const publicFolder = path.join(import.meta.dirname, "..", "public");

type Icon = { src: string; sizes: string };
const manifest: { background_color: string; theme_color: string; icons: Icon[] } = JSON.parse(
  readFileSync(path.join(publicFolder, "manifest.webmanifest"), "utf8"),
);

/** A PNG's width and height, from its header. */
function sizeOf(png: Buffer): string {
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
}

describe("the web app's manifest", () => {
  it("opens the installed app on the surface behind pages and lists, under a bar of the same colour", () => {
    expect(manifest.background_color).toBe(colours.surface);
    expect(manifest.theme_color).toBe(colours.surface);
  });

  it.each(manifest.icons)("lists $src at the size it is", (icon) => {
    const png = readFileSync(path.join(publicFolder, icon.src));
    expect(sizeOf(png)).toBe(icon.sizes);
  });
});
