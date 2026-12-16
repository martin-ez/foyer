// Writes the web app's service worker into an export of the web app, as `sw.js`: the worker in
// `service-worker.js`, with the list of the export's files it keeps. Run after `expo export`:
// `node scripts/write-service-worker.mjs <export folder>`.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The address the service worker answers from, at the export's root. */
export const serviceWorkerFile = "sw.js";

const workerSource = fileURLToPath(new URL("../service-worker.js", import.meta.url));

/** Files of an export the service worker doesn't keep: what Expo and Cloudflare read rather than
 *  serve, the worker itself, and the emoji font, about 5 MB, which pages fetch only once some
 *  text needs it. */
const notKept = [
  /^\/metadata\.json$/,
  /^\/_headers$/,
  /^\/_redirects$/,
  /^\/\.assetsignore$/,
  new RegExp(`^/${serviceWorkerFile.replace(".", "\\.")}$`),
  /\.map$/,
  /\/NotoColorEmoji\.[^/]*$/,
];

/**
 * The files of the export in `folder` that the service worker keeps, each at the address the app
 * asks for it, with a SHA-256 hash of its content. The app's page, `index.html`, is kept at `/`,
 * where it opens.
 * @param {string} folder
 * @returns {{ url: string; revision: string }[]}
 */
export function keptFiles(folder) {
  return filesIn(folder)
    .map((file) => `/${file.split(path.sep).join("/")}`)
    .filter((url) => !notKept.some((pattern) => pattern.test(url)))
    .map((url) => ({
      url: url === "/index.html" ? "/" : url,
      revision: hashOf(readFileSync(path.join(folder, url))),
    }))
    .sort((one, other) => (one.url < other.url ? -1 : one.url > other.url ? 1 : 0));
}

/**
 * The service worker for the export in `folder`: the worker's code, given the files it keeps and
 * a version named after them, so that any change to the export changes the worker, and browsers
 * take it as a new version.
 * @param {string} folder
 */
export function serviceWorkerFor(folder) {
  const files = keptFiles(folder);
  const version = hashOf(files.map(({ url, revision }) => `${url} ${revision}`).join("\n"));
  const source = readFileSync(workerSource, "utf8");
  const withFiles = fill(source, "/* files */ []", JSON.stringify(files));
  return fill(withFiles, '/* version */ ""', JSON.stringify(version.slice(0, 16)));
}

/**
 * @param {string} source
 * @param {string} placeholder
 * @param {string} value
 */
function fill(source, placeholder, value) {
  if (!source.includes(placeholder)) {
    throw new Error(`service-worker.js has no ${placeholder} to fill in`);
  }
  return source.replace(placeholder, () => value);
}

/** @param {string} folder @returns {string[]} */
function filesIn(folder) {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)));
}

/** @param {import("node:crypto").BinaryLike} content */
function hashOf(content) {
  return createHash("sha256").update(content).digest("hex");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2];
  if (!folder) throw new Error("Name the export's folder, such as dist");
  writeFileSync(path.join(folder, serviceWorkerFile), serviceWorkerFor(folder));
}
