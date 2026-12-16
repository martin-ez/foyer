// The web app's service worker. `scripts/write-service-worker.mjs` writes it into each export of
// the web app as `sw.js`, with that version's files in place of the empty list below.
//
// It keeps every file of its version on the device, and the app opens from them without waiting
// on the network. Each open, the app asks the browser to look for a newer `sw.js` in the
// background: a newer version keeps its own files, takes over once it has them all, and the next
// open uses it. The version before stays kept, so a page still open on it can open its views.

/** Every file of this version, at the address the app asks for it, with a SHA-256 hash of its
 *  content. `/` is the app's page, which answers every page address. */
const files = /* files */ [];

/** This version's name, from its files. */
const version = /* version */ "";

const keptPrefix = "foyer-version-";
const kept = `${keptPrefix}${version}`;
const notes = "foyer-notes";
const inUseNote = "/in-use";
const revisionHeader = "X-Foyer-Revision";

self.addEventListener("install", (event) => {
  event.waitUntil(keepFiles().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(forgetOlderVersions().then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    if (isPage(url)) event.respondWith(fromKept("/", request));
    return;
  }
  event.respondWith(fromKept(url.href, request));
});

/** Keeps every file of this version. A file an earlier version kept with the same content is
 *  copied from it, so a new version downloads only what changed. A file already kept by an
 *  attempt that failed part way isn't downloaded again. */
async function keepFiles() {
  const cache = await caches.open(kept);
  const earlier = (await caches.keys()).filter(
    (name) => name.startsWith(keptPrefix) && name !== kept,
  );
  const each = await Promise.allSettled(files.map((file) => keepFile(cache, earlier, file)));
  const failed = each.find(({ status }) => status === "rejected");
  if (failed) throw failed.reason;
}

async function keepFile(cache, earlier, { url, revision }) {
  if (await keptWith(cache, url, revision)) return;
  for (const name of earlier) {
    const found = await keptWith(await caches.open(name), url, revision);
    if (found) return cache.put(url, found);
  }
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const body = await response.arrayBuffer();
  if ((await hashOf(body)) !== revision) throw new Error(`${url} isn't this version's`);
  const type = response.headers.get("Content-Type") ?? "application/octet-stream";
  const headers = { "Content-Type": type, [revisionHeader]: revision };
  await cache.put(url, new Response(body, { headers }));
}

async function keptWith(cache, url, revision) {
  const found = await cache.match(url);
  return found?.headers.get(revisionHeader) === revision ? found : null;
}

/** Forgets every version but this one and the one in use before it, which a page still open on
 *  it may need. */
async function forgetOlderVersions() {
  const noted = await caches.open(notes);
  const before = await (await noted.match(inUseNote))?.text();
  const keep = new Set([kept, `${keptPrefix}${before}`]);
  const names = await caches.keys();
  const older = names.filter((name) => name.startsWith(keptPrefix) && !keep.has(name));
  await Promise.all(older.map((name) => caches.delete(name)));
  await noted.put(inUseNote, new Response(version));
}

/** Answers with the file this version keeps at `address`, or a file the version before it kept
 *  there, or else from the network. */
async function fromKept(address, request) {
  const own = await (await caches.open(kept)).match(address);
  if (own) return own;
  const before = await caches.match(address);
  return before ?? fetch(request);
}

/** Whether `url` is one of the app's pages, which the Worker answers with the app's page: any
 *  address but sign-in's whose last part has no dot, as a file's has. */
function isPage(url) {
  const name = url.pathname.split("/").pop() ?? "";
  return !url.pathname.startsWith("/auth/") && !name.includes(".");
}

async function hashOf(body) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", body));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
