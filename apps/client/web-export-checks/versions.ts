import { copyFileSync, cpSync, existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { expect } from "@playwright/test";
import { checksBackendAt } from "../web-checks/addresses";

const versionsFolder = path.join(__dirname, "versions");

/** The address of the export checks' backend. */
export const exportChecksBackend = checksBackendAt(8789);

/** The folder the export checks' backend serves as the web app's files, as the deployed Worker
 *  serves a deploy's. `deploy` replaces what's in it. */
export const servedFolder = path.join(versionsFolder, "served");

/** A version of the web app, exported by `export-versions.sh`. */
export type Version = { name: string; folder: string };

/** The web app as it is, exported as deploys export it. */
export const current: Version = { name: "current", folder: path.join(versionsFolder, "current") };

/** The web app exported without minifying, so that every file has another name than in `current`.
 *  It stands in for the version that a deploy replaces under an open tab. */
export const earlier: Version = { name: "earlier", folder: path.join(versionsFolder, "earlier") };

/** `current` without the Inbox view's file, standing in for a deploy that lost one of its files:
 *  the Inbox can't open, even after reloading for its file. */
export const missingInbox: Version = {
  name: "missing-inbox",
  folder: path.join(versionsFolder, "missing-inbox"),
};

const scriptsFolder = "_expo/static/js/web";

/** Serves `version` from the export checks' backend in place of the version it served before, as
 *  a deploy does: none of the earlier version's files are left, and its index arrives last.
 *  Returns once the backend has restarted, serving every file of the new version and none other. */
export async function deploy(version: Version) {
  const scripts = scriptsIn(version.folder);
  const servedScripts = scriptsIn(servedFolder);
  const gone = servedScripts.filter((script) => !scripts.includes(script));
  const servedIndex = path.join(servedFolder, "index.html");
  const served =
    existsSync(servedIndex) &&
    readFileSync(servedIndex, "utf8") === indexOf(version) &&
    servedScripts.join() === scripts.join();
  if (!served) {
    for (const file of readdirSync(servedFolder)) {
      rmSync(path.join(servedFolder, file), { recursive: true });
    }
    cpSync(version.folder, servedFolder, {
      recursive: true,
      filter: (file) => file !== path.join(version.folder, "index.html"),
    });
    copyFileSync(path.join(version.folder, "index.html"), servedIndex);
  }
  await expect
    .poll(() => servesOnly(version, gone), {
      message: `the export checks' backend has restarted with only the files of the ${version.name} version`,
      timeout: 30_000,
    })
    .toBe(true);
}

async function servesOnly(version: Version, gone: string[]): Promise<boolean> {
  const answer = (file: string, method = "GET") =>
    fetch(new URL(file, exportChecksBackend), { method }).catch(() => null);
  const index = await answer("/");
  if (!index?.ok || (await index.text()) !== indexOf(version)) return false;
  const script = (name: string) => answer(`/${scriptsFolder}/${name}`, "HEAD");
  const kept = await Promise.all(scriptsIn(version.folder).map(script));
  const left = await Promise.all(gone.map(script));
  return kept.every((each) => each?.ok) && left.every((each) => each?.status === 404);
}

function scriptsIn(folder: string): string[] {
  const scripts = path.join(folder, scriptsFolder);
  return existsSync(scripts) ? readdirSync(scripts).sort() : [];
}

/** The scripts that `version`'s page starts the app with, by their addresses. */
export function scriptsOf(version: Version): string[] {
  return [...indexOf(version).matchAll(/<script src="([^"]+)"/g)].flatMap(([, script]) =>
    script ? [script] : [],
  );
}

function indexOf(version: Version): string {
  return readFileSync(path.join(version.folder, "index.html"), "utf8");
}
