import { reset, runInDurableObject } from "cloudflare:test";
import { tarEntry } from "@foyer/cli/tar";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { everyCommand } from "../../cli/src/roots";
import type { Fetch, Surroundings } from "../../cli/src/surroundings";
import { Computer } from "../../cli/test/computer";
import { connectionsShare } from "../src/documents/connections";
import { requestBackend, requestBackendWith } from "./backend";
import { theStore } from "./documents/device";
import type { SignedIn } from "./documents/open-app";
import { settings } from "./programs";

const address = "https://foyer.example";
const minute = 60_000;
const connectedAt = Date.UTC(2026, 11, 2, 9, 30);

let sam: SignedIn;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: connectedAt - 5000 });
  const account = { subject: "sam", email: "housemate@example.com", name: "Sam" };
  const memberId = (await theStore().joinWith(account))?.id ?? "";
  sam = { memberId, token: await theStore().startSession(memberId) };
});

afterEach(async () => {
  vi.useRealTimers();
  await reset();
});

const codeIn = (written: string) => /[A-Z]{4}-[A-Z]{4}/.exec(written)?.[0] ?? "";

const approve = (code: string) =>
  settings(sam.token).approveCode({ code, timeZone: "Europe/Madrid" });

function computer(
  options: {
    fetch?: Fetch;
    environment?: Surroundings["environment"];
    onWait?: (code: string) => Promise<unknown>;
  } = {},
): Computer {
  const { environment, fetch = requestBackend, onWait = approve } = options;
  const made: Computer = new Computer({
    installedFrom: address,
    environment,
    fetch,
    wait: async (seconds) => {
      vi.setSystemTime(Date.now() + seconds * 1000);
      await onWait(codeIn(made.written));
    },
  });
  return made;
}

async function connected(options: Parameters<typeof computer>[0] = {}): Promise<Computer> {
  const first = computer();
  expect((await first.run("foyer auth login")).code).toBe(0);
  const made = computer(options);
  made.kept = first.kept;
  return made;
}

const connections = async () => (await settings(sam.token).listConnections({})).connections;

const works = async (made: Computer) => (await made.run("foyer auth status")).code === 0;

const countingRequests = () => {
  const asked: string[] = [];
  const fetch: Fetch = (url, init) => {
    asked.push(new URL(url).pathname.split("/").pop() ?? "");
    return requestBackend(url, init);
  };
  return { asked, fetch };
};

describe("the examples in the command's help", () => {
  const examples = everyCommand().flatMap(({ path, command }) =>
    command.examples.map(({ run, answer }) => ({ path, run, answer })),
  );
  const idIn = (text: string) => /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/.exec(text)?.[0] ?? "";

  it.each(examples)("$run answers what it says", async ({ path, run, answer }) => {
    const made = path === "auth login" ? computer() : await connected();

    const { code, written } = await made.run(run);

    expect(code).toBe(0);
    const asInHelp = [codeIn, idIn].reduce(
      (text, find) => (find(text) ? text.replaceAll(find(text), find(answer)) : text),
      written,
    );
    expect(asInHelp).toBe(`${answer}\n`);
  });
});

describe("logging in", () => {
  it("opens the page with the code in it, and names the connection after the computer", async () => {
    const made = computer();
    const { written } = await made.run("foyer auth login");

    expect(made.opened).toEqual([`${address}/connect?code=${codeIn(written)}`]);
    expect((await connections()).map(({ name }) => name)).toEqual(["Sam's laptop"]);
    expect(await works(made)).toBe(true);
  });

  it("leaves the browser alone with --no-browser, and uses the name it's given", async () => {
    const made = computer();
    await made.run('foyer auth login --no-browser --name "Build server"');

    expect(made.opened).toEqual([]);
    expect((await connections()).map(({ name }) => name)).toEqual(["Build server"]);
  });

  it("waits for as long as nobody answers, and through a lost connection", async () => {
    let waited = 0;
    let isOffline = false;
    const made = computer({
      fetch: async (url, init) => {
        if (isOffline) throw new TypeError("fetch failed");
        return requestBackend(url, init);
      },
      onWait: async (code) => {
        waited++;
        isOffline = waited === 2;
        if (waited === 4) await approve(code);
      },
    });

    expect((await made.run("foyer auth login")).code).toBe(0);
    expect(waited).toBe(4);
  });

  it.each([
    ["says so in time", async () => {}],
    [
      "can't be reached to say so",
      async () => {
        throw new TypeError("fetch failed");
      },
    ],
  ])("gives up once the code has ended, when Foyer %s", async (_, interrupt) => {
    let isWaiting = false;
    const made = computer({
      fetch: async (url, init) => {
        if (isWaiting) await interrupt();
        return requestBackend(url, init);
      },
      onWait: async () => {
        isWaiting = true;
      },
    });

    const { code, written } = await made.run("foyer auth login");

    expect(code).toBe(4);
    expect(written).toContain(
      "foyer: Nobody approved the code in its 10 minutes. Get a new one.\nRun next: foyer auth login\n",
    );
    expect(made.kept).toBeNull();
    expect(Date.now() - connectedAt).toBeLessThan(11 * minute);
  });

  it("keeps nothing when someone turns it down", async () => {
    const made = computer({ onWait: (code) => settings(sam.token).declineCode({ code }) });
    const { code, written } = await made.run("foyer auth login");

    expect(code).toBe(4);
    expect(written).toContain("Someone chose not to connect this computer.");
    expect(made.kept).toBeNull();
  });

  it("removes the computer's earlier connection", async () => {
    const made = await connected();
    const before = made.kept;

    await made.run("foyer auth login");

    expect((await connections()).map(({ removedAt }) => removedAt !== undefined)).toEqual([
      false,
      true,
    ]);
    expect(await works(made)).toBe(true);
    made.kept = before;
    expect(await works(made)).toBe(false);
  });

  it("leaves nothing connected when the computer can't keep the key", async () => {
    const made = computer();
    made.surroundings.kept.write = async () => {
      throw new Error("no space left on device");
    };

    const { code, written } = await made.run("foyer auth login");

    expect(code).toBe(1);
    expect(written).toContain("it isn't connected: no space left on device");
    expect((await connections()).every(({ removedAt }) => removedAt !== undefined)).toBe(true);
  });

  it("refuses while FOYER_KEY is set, without asking for a code", async () => {
    const { asked, fetch } = countingRequests();
    const made = computer({ fetch, environment: { FOYER_KEY: "foyer_a-key" } });
    const { code, written } = await made.run("foyer auth login --json");

    expect(code).toBe(4);
    expect(JSON.parse(written)).toMatchObject({ error: "refused", next: "foyer auth status" });
    expect(asked).toEqual([]);
  });
});

describe("logging out", () => {
  it("removes the connection and forgets its key", async () => {
    const made = await connected();
    await made.run("foyer auth logout");

    expect(made.kept).toBeNull();
    expect(await connections()).toMatchObject([{ removedAt: { seconds: expect.any(BigInt) } }]);
  });

  it("forgets the key of a connection that had already ended", async () => {
    const made = await connected();
    const [connection] = await connections();
    await settings(sam.token).removeConnection({ id: connection?.id });

    const { code, printed } = await made.run("foyer auth logout");

    expect({ code, printed }).toEqual({
      code: 0,
      printed: "This computer's connection had already ended.\n",
    });
    expect(made.kept).toBeNull();
  });

  it("says there's nothing to remove when the computer isn't connected", async () => {
    expect((await computer().run("foyer auth logout")).code).toBe(3);
  });

  it("removes the connection of FOYER_KEY, and leaves the key the computer keeps", async () => {
    const { key } = await settings(sam.token).makeKey({ name: "Cloud", timeZone: "Europe/Madrid" });
    const made = await connected({ environment: { FOYER_KEY: key } });

    const { printed } = await made.run("foyer auth logout");

    expect(printed).toContain('Removed "Cloud".');
    expect(await works(computerWith(made))).toBe(true);
  });
});

function computerWith({ kept }: Computer): Computer {
  const made = computer();
  made.kept = kept;
  return made;
}

describe("a command", () => {
  it("says how to connect when the computer isn't", async () => {
    const { code, printed, written } = await computer().run("foyer auth status");

    expect({ code, printed }).toEqual({ code: 3, printed: "" });
    expect(written).toBe(
      "foyer: This computer isn't connected to Foyer.\nRun next: foyer auth login\n",
    );
  });

  it("says where to make another key when the one in FOYER_KEY doesn't work", async () => {
    const made = computer({ environment: { FOYER_KEY: "foyer_removed" } });
    const { code, written } = await made.run("foyer auth status");

    expect(code).toBe(3);
    expect(written).toContain("Make another in Foyer's Settings, under Connected apps");
  });

  it("works without a key of its own where the network adds one", async () => {
    const { key } = await settings(sam.token).makeKey({ name: "Cloud", timeZone: "Europe/Madrid" });
    const made = computer({
      fetch: (url, init) => {
        const headers = { ...init.headers, Authorization: `Bearer ${key}` };
        return requestBackend(url, { ...init, headers });
      },
    });
    expect((await made.run("foyer auth status")).printed).toContain("Name in Settings: Cloud");
  });

  it("never sends the key to another Foyer than the one it's for", async () => {
    const sent: (string | undefined)[] = [];
    const made = await connected({
      environment: { FOYER_ADDRESS: "https://another.example" },
      fetch: (url, init) => {
        sent.push(init.headers.Authorization);
        return requestBackend(url, init);
      },
    });

    expect((await made.run("foyer auth status")).code).toBe(3);
    expect(sent).toEqual([undefined]);
  });

  it.each(["http://foyer.example", "foyer.example", "ftp://foyer.example"])(
    "asks nothing of %s, which isn't a Foyer's address",
    async (named) => {
      const { asked, fetch } = countingRequests();
      const made = computer({ fetch, environment: { FOYER_ADDRESS: named } });
      expect((await made.run("foyer auth status")).code).toBe(2);
      expect(asked).toEqual([]);
    },
  );

  it("says so when it doesn't know where Foyer is", async () => {
    const made = computer();
    made.surroundings.installedFrom = null;
    const { code, written } = await made.run("foyer auth status");
    expect(code).toBe(3);
    expect(written).toContain("Set FOYER_ADDRESS to its address");
  });

  it("stops at once when the day's share is used up, and says when to come back", async () => {
    const { asked, fetch } = countingRequests();
    const made = await connected({ fetch });
    const key = made.kept?.key ?? "";
    await runInDurableObject(theStore(), async (store) => {
      for (let used = 0; used < connectionsShare.requests; used++) {
        await store.connectionStatus(key);
      }
    });

    const { code, printed, written } = await made.run("foyer auth status");

    expect({ code, printed }).toEqual({ code: 5, printed: "" });
    expect(written).toContain("It starts again at 01:00. Don't try again before then.");
    expect(asked).toEqual(["GetStatus"]);
  });

  it.each([
    ["can't be reached", 6, () => Promise.reject(new TypeError("fetch failed"))],
    ["fails", 6, async () => new Response("error code: 1101", { status: 500 })],
    ["is busy", 6, async () => Response.json({ code: "unavailable" }, { status: 503 })],
    ["is out of requests", 6, async () => new Response("error code: 1027", { status: 429 })],
    ["is another version", 1, async () => new Response(null, { status: 404 })],
    ["breaks", 1, async () => Response.json({ code: "internal", message: "x" }, { status: 500 })],
  ])("tells it apart when Foyer %s", async (_, exitCode, fetch) => {
    const { code, printed, written } = await computer({ fetch }).run("foyer auth status");
    expect({ code, printed }).toEqual({ code: exitCode, printed: "" });
    expect(written).toMatch(/^foyer: .+\nRun next: foyer .+\n$/);
  });
});

describe("the package at /cli.tgz", () => {
  const packed = tarEntry("package/main.js", new TextEncoder().encode("// The command"));
  const withPackage = {
    WEB_APP: {
      fetch: async (asked: RequestInfo | URL) =>
        new URL(asked instanceof Request ? asked.url : asked).pathname === "/cli/package.tar"
          ? new Response(packed)
          : new Response(null, { status: 404 }),
    } as unknown as Fetcher,
  };

  it("holds the command, and the address it's installed from", async () => {
    const answer = await requestBackendWith(withPackage, `${address}/cli.tgz`);

    expect(answer.status).toBe(200);
    const unzipped = answer.body?.pipeThrough(new DecompressionStream("gzip"));
    const tar = await new Response(unzipped).text();
    expect(tar).toContain("package/main.js");
    expect(tar).toContain("package/household.json");
    expect(tar).toContain(`{"address":"${address}"}`);
    expect(tar.endsWith("\0".repeat(1024))).toBe(true);
  });

  it("isn't there on a backend deployed without the command", async () => {
    expect((await requestBackend(`${address}/cli.tgz`)).status).toBe(404);
  });

  it("only answers those who download it", async () => {
    const answer = await requestBackendWith(withPackage, `${address}/cli.tgz`, { method: "POST" });
    expect(answer.status).toBe(405);
  });
});
