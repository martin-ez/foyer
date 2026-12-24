import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const publicFolder = path.join(import.meta.dirname, "..", "public");
const page = readFileSync(path.join(publicFolder, "index.html"), "utf8");

type Icon = { src: string; sizes: string; purpose: string };

function linked(rel: string): string {
  const href = page.match(new RegExp(`<link rel="${rel}" href="([^"]+)"`))?.[1];
  if (!href) throw new Error(`The page links no ${rel}`);
  return href;
}

/** What's served at an address of the web app, whatever the version it asks for. */
function servedAt(address: string): Buffer {
  return readFileSync(path.join(publicFolder, pathnameOf(address)));
}

function pathnameOf(address: string): string {
  return new URL(address, "https://foyer.example").pathname;
}

function versioned(address: string): string {
  const version = createHash("sha256").update(servedAt(address)).digest("hex").slice(0, 8);
  return `${pathnameOf(address)}?v=${version}`;
}

function sizeOf(png: Buffer): string {
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
}

const manifest: { icons: Icon[] } & Record<string, unknown> = JSON.parse(
  servedAt(linked("manifest")).toString("utf8"),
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
    expect(sizeOf(servedAt(icon.src))).toBe(icon.sizes);
  });
});

describe("the web app's icons", () => {
  // Phones keep the icon they have until its address changes.
  it.each([...manifest.icons.map(({ src }) => src), linked("apple-touch-icon")])(
    "gives %s a new address whenever the picture changes",
    (address) => {
      expect(address).toBe(versioned(address));
    },
  );
});

describe("the web app's page", () => {
  it("gives an iPhone's home screen an icon of the size it shows", () => {
    expect(sizeOf(servedAt(linked("apple-touch-icon")))).toBe("180x180");
  });

  it("reaches under what a phone draws at the top and bottom of its screen", () => {
    expect(page).toMatch(/<meta name="viewport" content="[^"]*viewport-fit=cover[^"]*"/);
    expect(page).toContain(
      '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />',
    );
  });
});
