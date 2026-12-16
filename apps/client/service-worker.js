// The web app's service worker, written into each export as `sw.js` with its version's files. The
// app opens from the files it keeps, while a newer version keeps its own in the background and
// takes over, keeping the version before for pages still open on it until they reload.

const files = /* files */ [];
const version = /* version */ "";

const keptPrefix = "foyer-version-";
const kept = `${keptPrefix}${version}`;
const notes = "foyer-notes";
const inUseNote = "/in-use";
const revisionHeader = "X-Foyer-Revision";
const downloadsAtOnce = 4;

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

async function keepFiles() {
  const cache = await caches.open(kept);
  const earlier = (await caches.keys()).filter(
    (name) => name.startsWith(keptPrefix) && name !== kept,
  );
  const waiting = [...files];
  const failures = [];
  const keepWaiting = async () => {
    for (let file = waiting.shift(); file; file = waiting.shift()) {
      await keepFile(cache, earlier, file).catch((failure) => failures.push(failure));
    }
  };
  await Promise.all(Array.from({ length: downloadsAtOnce }, keepWaiting));
  if (failures.length > 0) throw failures[0];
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

async function forgetOlderVersions() {
  const noted = await caches.open(notes);
  const before = await (await noted.match(inUseNote))?.text();
  const keep = new Set([kept, `${keptPrefix}${before}`]);
  const names = await caches.keys();
  const older = names.filter((name) => name.startsWith(keptPrefix) && !keep.has(name));
  await Promise.all(older.map((name) => caches.delete(name)));
  await noted.put(inUseNote, new Response(version));
}

async function fromKept(address, request) {
  const own = await (await caches.open(kept)).match(address);
  if (own) return own;
  const before = await caches.match(address);
  return before ?? fetch(request);
}

function isPage(url) {
  const name = url.pathname.split("/").pop() ?? "";
  return !url.pathname.startsWith("/auth/") && !name.includes(".");
}

async function hashOf(body) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", body));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
