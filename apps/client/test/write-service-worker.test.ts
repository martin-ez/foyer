import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { keptFiles, serviceWorkerFor } from "../scripts/write-service-worker.mjs";

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), "foyer-export-"));
});

afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

function exportHolding(files: Record<string, string>) {
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    writeFileSync(path.join(folder, file), content);
  }
}

const sha256 = (content: string) => createHash("sha256").update(content).digest("hex");

const anExport = {
  "index.html": "<html>the app</html>",
  "canvaskit.wasm": "canvaskit",
  "_expo/static/js/web/__common-1a2b.js": "common",
  "_expo/static/js/web/[spaceId]-3c4d.js": "space",
  "assets/assets/fonts/IBMPlexSans-Regular.5e6f.woff2": "font",
  "icons/icon-192.png": "icon",
};

describe("keptFiles", () => {
  it("keeps every file of the export at the address the app asks for it, and its page at /", () => {
    exportHolding(anExport);

    expect(keptFiles(folder).map(({ url }) => url)).toEqual([
      "/",
      "/_expo/static/js/web/[spaceId]-3c4d.js",
      "/_expo/static/js/web/__common-1a2b.js",
      "/assets/assets/fonts/IBMPlexSans-Regular.5e6f.woff2",
      "/canvaskit.wasm",
      "/icons/icon-192.png",
    ]);
  });

  it("gives each file a SHA-256 hash of its content", () => {
    exportHolding(anExport);

    const files = keptFiles(folder);

    expect(files.find(({ url }) => url === "/")?.revision).toBe(sha256("<html>the app</html>"));
    expect(files.find(({ url }) => url === "/canvaskit.wasm")?.revision).toBe(sha256("canvaskit"));
  });

  it("leaves out what Expo and Cloudflare read, the worker itself, and the emoji font", () => {
    exportHolding({
      ...anExport,
      "metadata.json": "{}",
      _headers: "/*",
      _redirects: "/ /calendar",
      ".assetsignore": "*.map",
      "sw.js": "an earlier worker",
      "_expo/static/js/web/__common-1a2b.js.map": "{}",
      "assets/assets/fonts/NotoColorEmoji.7a8b.ttf": "emoji",
    });

    expect(keptFiles(folder)).toHaveLength(Object.keys(anExport).length);
  });
});

describe("serviceWorkerFor", () => {
  it("is the same worker for the same export", () => {
    exportHolding(anExport);

    expect(serviceWorkerFor(folder)).toBe(serviceWorkerFor(folder));
  });

  it("is another worker once any file of the export changes, so browsers take it as a new version", () => {
    exportHolding(anExport);
    const before = serviceWorkerFor(folder);

    exportHolding({ "canvaskit.wasm": "another canvaskit" });

    expect(serviceWorkerFor(folder)).not.toBe(before);
  });

  it("lists the files it keeps, with their hashes", () => {
    exportHolding(anExport);

    const worker = serviceWorkerFor(folder);

    for (const { url, revision } of keptFiles(folder)) {
      expect(worker).toContain(JSON.stringify({ url, revision }));
    }
  });
});
