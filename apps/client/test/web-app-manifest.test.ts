import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { colours } from "../src/design/tokens";

const publicFolder = path.join(import.meta.dirname, "..", "public");
const page = readFileSync(path.join(publicFolder, "index.html"), "utf8");

type Icon = { src: string; sizes: string; purpose: string };

function linked(rel: string): Buffer {
  const href = page.match(new RegExp(`<link rel="${rel}" href="([^"]+)"`))?.[1];
  if (!href) throw new Error(`The page links no ${rel}`);
  return readFileSync(path.join(publicFolder, href));
}

function sizeOf(png: Buffer): string {
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
}

const manifest: { icons: Icon[] } & Record<string, unknown> = JSON.parse(
  linked("manifest").toString("utf8"),
);

describe("the web app's manifest", () => {
  it("installs Foyer to open from its start without the browser's bars", () => {
    expect(manifest).toMatchObject({ name: "Foyer", start_url: "/", display: "standalone" });
  });

  it("offers the icon sizes phones ask for, and one they can crop to their shape", () => {
    const offered = manifest.icons.map((icon) => `${icon.sizes} ${icon.purpose}`);
    expect(offered).toEqual(
      expect.arrayContaining(["192x192 any", "512x512 any", "512x512 maskable"]),
    );
  });

  it.each(manifest.icons)("lists $src at the size it is", (icon) => {
    expect(sizeOf(readFileSync(path.join(publicFolder, icon.src)))).toBe(icon.sizes);
  });
});

describe("the web app's page", () => {
  it("gives an iPhone's home screen an icon of the size it shows", () => {
    expect(sizeOf(linked("apple-touch-icon"))).toBe("180x180");
  });

  it("shows the surface's colour from its first frame, before the app's code runs", () => {
    const paper = colours.surface.toLowerCase();
    const pageColour = page.match(/html,\s*body\s*\{[^}]*background-color:\s*([^;]+);/)?.[1];
    expect(pageColour?.toLowerCase()).toBe(paper);
    expect(String(manifest.background_color).toLowerCase()).toBe(paper);
  });
});
