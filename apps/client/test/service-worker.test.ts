import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { serviceWorkerFor } from "../scripts/write-service-worker.mjs";

const origin = "https://foyer.example";

type Stored = { body: ArrayBuffer; headers: [string, string][] };

/** The browser's Cache Storage, kept in memory, shared by every version of the worker as a
 *  browser's is. */
class CacheStorageInMemory {
  readonly stores = new Map<string, Map<string, Stored>>();

  async open(name: string) {
    let store = this.stores.get(name);
    if (!store) {
      store = new Map();
      this.stores.set(name, store);
    }
    return cacheOf(store);
  }

  async keys() {
    return [...this.stores.keys()];
  }

  async delete(name: string) {
    return this.stores.delete(name);
  }

  async match(address: string) {
    for (const store of this.stores.values()) {
      const found = await cacheOf(store).match(address);
      if (found) return found;
    }
    return undefined;
  }

  /** Every address kept, by every version. */
  keptAddresses(): string[] {
    return [...this.stores.values()].flatMap((store) => [...store.keys()]);
  }
}

function cacheOf(store: Map<string, Stored>) {
  return {
    async match(address: string) {
      const stored = store.get(new URL(address, origin).href);
      return stored && new Response(stored.body.slice(0), { headers: stored.headers });
    },
    async put(address: string, response: Response) {
      const body = await response.arrayBuffer();
      store.set(new URL(address, origin).href, { body, headers: [...response.headers] });
    },
  };
}

type Request = { url: string; method: string; mode: string };

/** The network, answering the files of the export it serves, and what it was asked for. */
class Network {
  files: Record<string, string> = {};
  online = true;
  readonly asked: string[] = [];

  readonly fetch = async (input: string | Request) => {
    const address = new URL(typeof input === "string" ? input : input.url, origin);
    this.asked.push(address.pathname);
    if (!this.online) throw new TypeError("Failed to fetch");
    const file = address.pathname === "/" ? "index.html" : address.pathname.slice(1);
    const content = this.files[file];
    if (content === undefined) return new Response("not found", { status: 404 });
    return new Response(content, { headers: { "Content-Type": typeOf(file) } });
  };
}

function typeOf(file: string): string {
  if (file.endsWith(".html")) return "text/html";
  if (file.endsWith(".wasm")) return "application/wasm";
  return "text/javascript";
}

type Listener = (event: object) => void;

/** A version of the web app's service worker, as `sw.js` from the export the network serves, run
 *  as a browser runs it, with `caches` and the network. */
class Worker {
  private readonly listeners = new Map<string, Listener>();

  constructor(source: string, caches: CacheStorageInMemory, network: Network) {
    const self = {
      location: { origin },
      addEventListener: (type: string, listener: Listener) => this.listeners.set(type, listener),
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    };
    runInNewContext(source, { self, caches, fetch: network.fetch, crypto, Response, URL });
  }

  /** Installs the worker, keeping its version's files. */
  install(): Promise<void> {
    return this.untilDone("install");
  }

  /** Lets the worker take over from the version before it. */
  activate(): Promise<void> {
    return this.untilDone("activate");
  }

  /** What the worker answers a request with, or null when it leaves it to the network. */
  async answer(address: string, { method = "GET", mode = "cors" } = {}) {
    let answered: Promise<Response> | null = null;
    this.listeners.get("fetch")?.({
      request: { url: new URL(address, origin).href, method, mode },
      respondWith: (response: Promise<Response>) => {
        answered = response;
      },
    });
    return answered === null ? null : ((await answered) as Response);
  }

  private async untilDone(type: string) {
    let done: Promise<unknown> = Promise.resolve();
    this.listeners.get(type)?.({ waitUntil: (work: Promise<unknown>) => (done = work) });
    await done;
  }
}

let folder: string;
let caches: CacheStorageInMemory;
let network: Network;

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), "foyer-export-"));
  caches = new CacheStorageInMemory();
  network = new Network();
});

afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

/** Deploys an export holding `files`, and gives its service worker, as the browser finds it. */
function deploy(files: Record<string, string>): Worker {
  rmSync(folder, { recursive: true, force: true });
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    writeFileSync(path.join(folder, file), content);
  }
  network.files = files;
  return new Worker(serviceWorkerFor(folder), caches, network);
}

async function installed(worker: Worker): Promise<Worker> {
  await worker.install();
  await worker.activate();
  network.asked.length = 0;
  return worker;
}

const first = {
  "index.html": "<html>first</html>",
  "canvaskit.wasm": "canvaskit",
  "_expo/static/js/web/__common-aaaa.js": "common, first",
  "_expo/static/js/web/inbox-aaaa.js": "inbox, first",
  "assets/assets/fonts/NotoColorEmoji.ffff.ttf": "emoji",
};

const second = {
  ...first,
  "index.html": "<html>second</html>",
  "_expo/static/js/web/inbox-bbbb.js": "inbox, second",
};
delete (second as Record<string, string>)["_expo/static/js/web/inbox-aaaa.js"];

const third = {
  ...second,
  "index.html": "<html>third</html>",
  "_expo/static/js/web/inbox-cccc.js": "inbox, third",
};
delete (third as Record<string, string>)["_expo/static/js/web/inbox-bbbb.js"];

describe("the web app's service worker", () => {
  it("downloads every file of its version but the emoji font when installed", async () => {
    await deploy(first).install();

    expect(network.asked.sort()).toEqual([
      "/",
      "/_expo/static/js/web/__common-aaaa.js",
      "/_expo/static/js/web/inbox-aaaa.js",
      "/canvaskit.wasm",
    ]);
  });

  it.each(["/", "/calendar", "/spaces/1?open=true", "/calendar/2026-12-16/"])(
    "opens the app's page at %s from what it keeps, without the network",
    async (address) => {
      const worker = await installed(deploy(first));
      network.online = false;

      const page = await worker.answer(address, { mode: "navigate" });

      expect(await page?.text()).toBe("<html>first</html>");
      expect(page?.headers.get("Content-Type")).toBe("text/html");
    },
  );

  it("answers the app's files from what it keeps, without the network", async () => {
    const worker = await installed(deploy(first));
    network.online = false;

    const canvasKit = await worker.answer("/canvaskit.wasm");

    expect(await canvasKit?.text()).toBe("canvaskit");
    expect(canvasKit?.headers.get("Content-Type")).toBe("application/wasm");
  });

  it("asks the network for a file it doesn't keep", async () => {
    const worker = await installed(deploy(first));

    const emoji = await worker.answer("/assets/assets/fonts/NotoColorEmoji.ffff.ttf");

    expect(await emoji?.text()).toBe("emoji");
    expect(network.asked).toEqual(["/assets/assets/fonts/NotoColorEmoji.ffff.ttf"]);
  });

  it.each([
    ["sign-in's pages", "/auth/google", { mode: "navigate" }],
    ["what's sent to the backend", "/foyer.session.v1.SessionService/GetSession", { method: "POST" }],
    ["other sites", "https://accounts.google.com/o/oauth2", {}],
  ])("leaves %s to the network", async (_, address, request) => {
    const worker = await installed(deploy(first));

    expect(await worker.answer(address, request)).toBeNull();
  });

  it("downloads only the files a new version changed", async () => {
    await installed(deploy(first));

    await deploy(second).install();

    expect(network.asked.sort()).toEqual(["/", "/_expo/static/js/web/inbox-bbbb.js"]);
  });

  it("opens the new version's page once it takes over", async () => {
    await installed(deploy(first));
    const worker = await installed(deploy(second));

    const page = await worker.answer("/calendar", { mode: "navigate" });

    expect(await page?.text()).toBe("<html>second</html>");
  });

  it("keeps the version before for pages still open on it, and forgets older ones", async () => {
    await installed(deploy(first));
    const secondWorker = await installed(deploy(second));
    network.online = false;
    const firstInbox = await secondWorker.answer("/_expo/static/js/web/inbox-aaaa.js");
    network.online = true;

    await installed(deploy(third));

    expect(await firstInbox?.text()).toBe("inbox, first");
    const kept = caches.keptAddresses();
    expect(kept).toContain(`${origin}/_expo/static/js/web/inbox-bbbb.js`);
    expect(kept).not.toContain(`${origin}/_expo/static/js/web/inbox-aaaa.js`);
  });

  it("doesn't install when a file the network gives isn't its version's", async () => {
    const worker = deploy(first);
    network.files = { ...first, "canvaskit.wasm": "another deploy's canvaskit" };

    await expect(worker.install()).rejects.toThrow("/canvaskit.wasm");
  });

  it("doesn't install while a file of its version is missing, and downloads only what's left when it tries again", async () => {
    const worker = deploy(first);
    network.files = Object.fromEntries(
      Object.entries(first).filter(([file]) => file !== "canvaskit.wasm"),
    );
    await expect(worker.install()).rejects.toThrow("/canvaskit.wasm answered 404");
    network.files = first;
    network.asked.length = 0;

    await worker.install();

    expect(network.asked).toEqual(["/canvaskit.wasm"]);
  });
});
