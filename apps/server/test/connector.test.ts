import { reset, runInDurableObject } from "cloudflare:test";
import { Code } from "@connectrpc/connect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { everyCommand } from "../../cli/src/roots";
import { connectionsShare } from "../src/connections";
import { backendUrl, requestBackend, whileMembersAre } from "./backend";
import {
  answerOf,
  askForKeys,
  askingAs,
  claude,
  claudeCode,
  connectApp,
  connectorUrl,
  type Keys,
  publish,
  refresh,
  sendNewestToConnector,
  sendToConnector,
  use,
} from "./claude";
import { theStore } from "./device";
import { type SignedIn, signIn } from "./open-app";
import { program, refusalOf, settings } from "./programs";

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const now = Date.UTC(2054, 11, 22, 9);
const timeZone = "Europe/Madrid";

let alex: SignedIn;
let sam: SignedIn;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now });
  alex = await signIn("member@example.com");
  sam = await signIn("housemate@example.com");
  publish({ [claude.client_id]: claude, [claudeCode.client_id]: claudeCode });
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

const later = (time: number) => vi.setSystemTime(Date.now() + time);

const works = async (key: string) => (await sendToConnector(key, "tools/list")).status === 200;

const errorIn = async (response: Response) => [
  response.status,
  ((await response.json()) as { error: string }).error,
];

const invalidGrant = [400, "invalid_grant"];

const refreshed = async (refreshKey: string) => (await refresh(refreshKey)).json<Keys>();

async function saidYes() {
  const { asked, verifier, redirectUri } = await askingAs(claude);
  const { address } = await settings(sam.token).approveApp({ asked, timeZone });
  const { searchParams } = new URL(address);
  expect([searchParams.get("state"), searchParams.get("iss")]).toEqual([
    "where Claude was",
    backendUrl,
  ]);
  return {
    grant_type: "authorization_code",
    code: searchParams.get("code") ?? "",
    redirect_uri: redirectUri,
    client_id: claude.client_id,
    code_verifier: verifier,
  };
}

const connectionsOf = async ({ token }: SignedIn) =>
  (await settings(token).listConnections({})).connections;

const isNotAnApp = {
  code: Code.InvalidArgument,
  message: "This isn't an app that can connect.",
};

describe("how Claude finds out how to sign in", () => {
  it("starts from the connector's own address, which answers nobody without a key", async () => {
    const answer = await sendToConnector(null, "initialize");

    expect(answer.status).toBe(401);
    const described = `${backendUrl}/.well-known/oauth-protected-resource/mcp`;
    expect(answer.headers.get("WWW-Authenticate")).toBe(`Bearer resource_metadata="${described}"`);
    for (const address of [described, `${backendUrl}/.well-known/oauth-protected-resource`]) {
      expect(await (await requestBackend(address)).json()).toMatchObject({
        resource: connectorUrl,
        authorization_servers: [backendUrl],
      });
    }
  });

  it("has what Claude needs to choose its published document", async () => {
    const address = `${backendUrl}/.well-known/oauth-authorization-server`;
    expect(await (await requestBackend(address)).json()).toMatchObject({
      issuer: backendUrl,
      authorization_endpoint: `${backendUrl}/connect`,
      token_endpoint: `${backendUrl}/auth/token`,
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      client_id_metadata_document_supported: true,
    });
  });
});

describe("the page that connects an app", () => {
  it("says who is asking, who says so, and where the answer goes", async () => {
    const asking = await askingAs(claude);

    const told = await settings(alex.token).lookUpApp({ asked: asking.asked });

    expect(told).toMatchObject({ name: "Claude", publisher: "claude.ai", goesTo: "claude.ai" });
    const declined = new URL(told.declineAddress);
    expect(declined.origin + declined.pathname).toBe(asking.redirectUri);
    expect(Object.fromEntries(declined.searchParams)).toEqual({
      error: "access_denied",
      state: "where Claude was",
      iss: backendUrl,
    });
  });

  it.each(["http://localhost:3118/callback", "http://127.0.0.1:50321/callback"])(
    "lets the answer to Claude Code go to %s, whichever port it is",
    async (redirect_uri) => {
      const { asked } = await askingAs(claudeCode, { redirect_uri });
      expect(await settings(alex.token).lookUpApp({ asked })).toMatchObject({
        name: "Claude Code",
        goesTo: "",
      });
    },
  );

  it.each([
    ["an address its document doesn't have", { redirect_uri: "https://claude.ai/elsewhere" }],
    ["another site", { redirect_uri: "https://evil.example/api/mcp/auth_callback" }],
    [
      "the member's computer, when its document has only sites",
      { redirect_uri: "http://localhost/callback" },
    ],
    ["no address", { redirect_uri: "" }],
  ])("refuses an app whose answer would go to %s", async (_, changed) => {
    const { asked } = await askingAs(claude, changed);
    const { lookUpApp, approveApp } = settings(alex.token);
    expect(await refusalOf(lookUpApp({ asked }))).toEqual(isNotAnApp);
    expect(await refusalOf(approveApp({ asked, timeZone }))).toEqual(isNotAnApp);
  });

  it.each([
    ["without a proof", { code_challenge: "" }],
    ["with a proof anyone could copy", { code_challenge_method: "plain" }],
    ["for a key at once", { response_type: "token" }],
    ["for another site's connector", { resource: "https://other.example/mcp" }],
  ])("refuses an app that asks %s", async (_, changed) => {
    const { asked } = await askingAs(claude, changed);
    expect(await refusalOf(settings(alex.token).lookUpApp({ asked }))).toEqual(isNotAnApp);
  });

  it.each([
    "https://evil.example/client",
    "https://claude.ai.evil.example/client",
    "http://claude.ai/client",
    "https://claude.ai/missing",
    "not an address",
  ])("refuses the app that %s describes, and asks nobody else about it", async (client_id) => {
    const asked = publish({
      "https://evil.example/client": { ...claude, client_id: "https://evil.example/client" },
    });
    const asking = await askingAs({ ...claude, client_id });
    expect(await refusalOf(settings(alex.token).lookUpApp(asking))).toEqual(isNotAnApp);
    const others = asked.mock.calls.filter(
      ([input]) => !String(input).startsWith("https://claude.ai/"),
    );
    expect(others).toEqual([]);
  });

  it("refuses an app whose document describes another", async () => {
    publish({ [claude.client_id]: claudeCode });
    const asking = await askingAs(claude);
    expect(await refusalOf(settings(alex.token).lookUpApp(asking))).toEqual(isNotAnApp);
  });

  it.each([
    ["can't be reached", async () => Promise.reject(new TypeError("Network connection lost."))],
    ["sends Foyer elsewhere", async () => Response.redirect("https://evil.example/client")],
    ["answers with a page", async () => new Response("<h1>Claude</h1>")],
  ])("refuses an app while the site that describes it %s", async (_, answer) => {
    const asked = vi.spyOn(globalThis, "fetch").mockImplementation(answer);
    const asking = await askingAs(claude);
    expect(await refusalOf(settings(alex.token).lookUpApp(asking))).toEqual(isNotAnApp);
    expect(asked).toHaveBeenCalledOnce();
  });

  it.each([undefined, " ", "n".repeat(500)])(
    "calls an app by its site when its document says it's called %j",
    async (client_name) => {
      publish({ [claude.client_id]: { ...claude, client_name } });
      const { asked } = await askingAs(claude);
      expect((await settings(alex.token).lookUpApp({ asked })).name).toBe("claude.ai");
    },
  );

  it("answers only whoever is signed in, and never a connection's key", async () => {
    const { access_token } = await connectApp(alex);
    const { asked } = await askingAs(claude);
    for (const secret of [undefined, access_token]) {
      const { lookUpApp, approveApp } = settings(secret);
      expect((await refusalOf(lookUpApp({ asked })))?.code).toBe(Code.Unauthenticated);
      expect((await refusalOf(approveApp({ asked, timeZone })))?.code).toBe(Code.Unauthenticated);
    }
  });
});

describe("collecting a member's yes", () => {
  it("connects the app as the member, whose Connected apps show it", async () => {
    const answer = await askForKeys(await saidYes());

    expect(answer.headers.get("Cache-Control")).toBe("no-store");
    const keys = await answer.json<Keys>();
    expect(keys).toMatchObject({ token_type: "Bearer", expires_in: 3600 });
    expect(await program(keys.access_token).getStatus({})).toMatchObject({
      member: { id: sam.memberId },
      connectionName: "Claude",
      timeZone,
    });
    expect(await connectionsOf(sam)).toMatchObject([{ name: "Claude" }]);
    expect(await connectionsOf(alex)).toEqual([]);
  });

  it("works once", async () => {
    const form = await saidYes();
    expect((await askForKeys(form)).status).toBe(200);
    expect(await errorIn(await askForKeys(form))).toEqual(invalidGrant);
    expect(await connectionsOf(sam)).toHaveLength(1);
  });

  it("works for a minute", async () => {
    const form = await saidYes();
    later(minute);
    expect(await errorIn(await askForKeys(form))).toEqual(invalidGrant);
  });

  it.each([
    ["can't prove it's the one that asked", { code_verifier: "a guess" }],
    ["is another one", { client_id: claudeCode.client_id }],
    ["wants it sent elsewhere", { redirect_uri: "https://claude.ai/elsewhere" }],
  ])("gives an app that %s nothing, and uses up the code", async (_, changed) => {
    const form = await saidYes();
    expect(await errorIn(await askForKeys({ ...form, ...changed }))).toEqual(invalidGrant);
    expect(await errorIn(await askForKeys(form))).toEqual(invalidGrant);
    expect(await connectionsOf(sam)).toEqual([]);
  });

  it.each([
    ["nothing", {}, "invalid_request"],
    ["a password's keys", { grant_type: "password" }, "unsupported_grant_type"],
    [
      "keys for another site",
      { grant_type: "refresh_token", resource: "https://other.example/mcp" },
      "invalid_target",
    ],
  ])("refuses an app that asks for %s", async (_, form: Record<string, string>, error) => {
    expect(await errorIn(await askForKeys(form))).toEqual([400, error]);
  });
});

describe("asking for keys", () => {
  it.each([
    ["without posting", { method: "GET" }, 405],
    ["with something other than a form", { method: "POST", body: "{}" }, 400],
  ])("is refused %s", async (_, request, status) => {
    expect((await requestBackend(`${backendUrl}/auth/token`, request)).status).toBe(status);
  });
});

describe("an app's keys", () => {
  it("make calls for an hour, and a refresh key gets the next ones", async () => {
    const first = await connectApp(alex);
    later(hour);
    expect(await works(first.access_token)).toBe(false);
    expect(
      (await sendToConnector(first.access_token, "ping")).headers.get("WWW-Authenticate"),
    ).toContain('error="invalid_token"');

    const second = await refreshed(first.refresh_token);

    expect(await works(second.access_token)).toBe(true);
    expect(await connectionsOf(alex)).toHaveLength(1);
  });

  it("aren't each other: a refresh key makes no calls, and a key for calls gets no others", async () => {
    const { access_token, refresh_token } = await connectApp(alex);
    expect(await works(refresh_token)).toBe(false);
    expect((await refusalOf(program(refresh_token).getStatus({})))?.code).toBe(
      Code.Unauthenticated,
    );
    expect(await errorIn(await refresh(access_token))).toEqual(invalidGrant);
  });

  it("only refresh for the app they were given to", async () => {
    const { refresh_token } = await connectApp(alex);
    expect(await errorIn(await refresh(refresh_token, claudeCode))).toEqual(invalidGrant);
    expect((await refresh(refresh_token)).status).toBe(200);
  });

  it("can be asked for again with the same refresh key when the answer was lost", async () => {
    const first = await connectApp(alex);
    await refresh(first.refresh_token);
    later(3 * day);

    const second = await refreshed(first.refresh_token);

    expect(await works(second.access_token)).toBe(true);
  });

  it("can be asked for twice at once, and both answers work", async () => {
    const first = await connectApp(alex);
    const one = await refreshed(first.refresh_token);
    expect(await works(one.access_token)).toBe(true);
    later(minute - 1);

    const other = await refreshed(first.refresh_token);

    expect([await works(one.access_token), await works(other.access_token)]).toEqual([true, true]);
  });

  it.each([
    ["key for calls", (keys: Keys) => works(keys.access_token)],
    ["refresh key", (keys: Keys) => refresh(keys.refresh_token)],
  ])(
    "end the connection for good when a refresh key is used a minute after the %s it gave",
    async (_, useIt) => {
      const first = await connectApp(alex);
      const second = await refreshed(first.refresh_token);
      await useIt(second);
      later(minute);

      expect(await errorIn(await refresh(first.refresh_token))).toEqual(invalidGrant);

      expect(await works(second.access_token)).toBe(false);
      expect(await errorIn(await refresh(second.refresh_token))).toEqual(invalidGrant);
      const [ended] = await connectionsOf(alex);
      expect(ended?.removedAt).toBeDefined();
      const { restoreConnection } = settings(alex.token);
      expect((await refusalOf(restoreConnection({ id: ended?.id })))?.code).toBe(Code.NotFound);
    },
  );

  it("stop when the member removes the app, and work again if they take that back", async () => {
    const { access_token, refresh_token } = await connectApp(alex);
    const id = (await connectionsOf(alex))[0]?.id;

    await settings(alex.token).removeConnection({ id });
    expect(await works(access_token)).toBe(false);
    expect(await errorIn(await refresh(refresh_token))).toEqual(invalidGrant);

    await settings(alex.token).restoreConnection({ id });
    expect(await works(access_token)).toBe(true);
    expect((await refresh(refresh_token)).status).toBe(200);
  });

  it("wait while the allowlist can't be read, and work again once it's right", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const { access_token, refresh_token } = await connectApp(alex);

    await whileMembersAre("member@example.com", async () => {
      expect(await errorIn(await refresh(refresh_token))).toEqual([503, "temporarily_unavailable"]);
      expect(await works(access_token)).toBe(true);
      expect(await use(access_token, "look", ["calendar", "today"])).toMatchObject({
        failed: true,
        written: expect.stringContaining("The household can't be reached right now."),
      });
    });

    expect((await use(access_token, "look", ["calendar", "today"])).failed).toBe(false);
    expect((await refresh(refresh_token)).status).toBe(200);
  });

  it("stop for good when the member's email leaves the allowlist", async () => {
    const { access_token, refresh_token } = await connectApp(alex);

    await whileMembersAre('["housemate@example.com"]', async () => {
      expect(await errorIn(await refresh(refresh_token))).toEqual(invalidGrant);
      expect(await works(access_token)).toBe(false);
    });

    expect(await errorIn(await refresh(refresh_token))).toEqual(invalidGrant);
  });

  it("stop after 90 days without use", async () => {
    const { refresh_token } = await connectApp(alex);
    later(90 * day);
    expect(await errorIn(await refresh(refresh_token))).toEqual(invalidGrant);
  });

  it("stop when the household is restored, as does a yes that waits", async () => {
    const { access_token, refresh_token } = await connectApp(alex);
    const waiting = await saidYes();

    await theStore().startNewGeneration();

    expect(await errorIn(await askForKeys(waiting))).toEqual(invalidGrant);
    expect(await works(access_token)).toBe(false);
    expect(await errorIn(await refresh(refresh_token))).toEqual(invalidGrant);
  });

  it("are kept only as their hashes, as is the code of a yes", async () => {
    const { access_token, refresh_token } = await connectApp(alex);
    const { asked } = await askingAs(claude);
    const { address } = await settings(alex.token).approveApp({ asked, timeZone });
    const stored = await runInDurableObject(theStore(), (_, { storage: { sql } }) =>
      JSON.stringify(
        ["connections", "connection_keys", "connection_codes"].map((table) =>
          sql.exec(`SELECT * FROM ${table}`).toArray(),
        ),
      ),
    );
    expect(stored).toContain(claude.client_id);
    for (const secret of [
      access_token.replace("foyer_", ""),
      refresh_token.replace("foyer_refresh_", ""),
      new URL(address).searchParams.get("code") ?? "",
    ]) {
      expect(stored).not.toContain(secret);
    }
  });

  it("wait until the day ends once the connections' share is used up", async () => {
    const { access_token, refresh_token } = await connectApp(alex);
    await runInDurableObject(theStore(), async (store) => {
      for (let made = 0; made < connectionsShare.requests; made++) {
        await store.connectionStatus(access_token);
      }
    });

    const answer = await refresh(refresh_token);

    expect([answer.status, answer.headers.get("Retry-After")]).toEqual([429, String(15 * 3600)]);
    expect(await use(access_token, "look", ["calendar", "today"])).toMatchObject({
      failed: true,
      written: expect.stringContaining("have used up their share of today"),
    });
    vi.setSystemTime(Date.UTC(2054, 11, 23));
    expect((await refresh(refresh_token)).status).toBe(200);
  });
});

describe("the tools", () => {
  type Listed = { name: string; description: string; annotations: Record<string, boolean> };

  const listed = async (key: string) =>
    (await answerOf<{ tools: Listed[] }>(await sendToConnector(key, "tools/list"))).tools;

  it("are few, and tell looking from changing", async () => {
    const { access_token } = await connectApp(alex);

    const tools = await listed(access_token);

    expect(tools.map(({ name, annotations }) => [name, annotations.readOnlyHint])).toEqual([
      ["look", true],
      ["change", false],
      ["help", true],
    ]);
  });

  it("have a place for each command that needs no computer, with the command's own words", async () => {
    const { access_token } = await connectApp(alex);
    const [look, change] = await listed(access_token);
    for (const { path, command } of everyCommand()) {
      const line = `- ${path}: ${command.does}`;
      expect([look, change].map((tool) => tool?.description.includes(line))).toEqual([
        command.kind === "look",
        command.kind === "change",
      ]);
    }
  });

  it("fit in what Claude Code reads of them", async () => {
    const { access_token } = await connectApp(alex);
    const { instructions } = await answerOf<{ instructions: string }>(
      await sendToConnector(access_token, "initialize", {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "claude-ai", version: "1" },
      }),
    );
    const texts = [instructions, ...(await listed(access_token)).map((tool) => tool.description)];
    expect(Math.max(...texts.map((text) => text.length))).toBeLessThanOrEqual(4096);
  });

  it("change things as the member, who can take each back in Connected apps", async () => {
    const { access_token } = await connectApp(alex);

    const added = await use(access_token, "change", ["item", "add", "Buy candles, 3 boxes"]);

    expect(added).toMatchObject({ failed: false });
    expect(added.written).toContain("Added “Buy candles, 3 boxes” to Inbox");
    const found = () => use(access_token, "look", ["item", "search", "candles"]);
    expect((await found()).written).toContain("Buy candles, 3 boxes");
    const [connection] = await connectionsOf(alex);
    const connectionId = connection?.id ?? "";
    const { actions } = await settings(alex.token).listActions({ connectionId });
    expect(actions.map(({ what }) => what)).toEqual(["Added “Buy candles, 3 boxes” to Inbox"]);
    await settings(alex.token).undoAction({ connectionId, actionId: actions[0]?.id });
    expect((await found()).written).not.toContain("Buy candles, 3 boxes");
  });

  it("write a long text at once", async () => {
    const { access_token } = await connectApp(alex);
    const text = "## Party\n- [ ] Blow up the balloons\nCake at “eight”, with **six** candles";

    await use(access_token, "change", ["line", "add", "--file", "-"], text);

    const { written } = await use(access_token, "look", ["space", "show", "Inbox"]);
    for (const line of text.split("\n")) expect(written).toContain(line);
  });

  it("explain a command as the command line does", async () => {
    const { access_token } = await connectApp(alex);
    const asked = await use(access_token, "help", ["item", "add"]);
    expect(asked).toEqual({ failed: false, written: expect.stringContaining("foyer item add") });
    expect((await use(access_token, "look", ["item", "show", "--help"])).failed).toBe(false);
  });

  it("take a command as its help writes it, with foyer in front", async () => {
    const { access_token } = await connectApp(alex);
    const { failed, written } = await use(access_token, "look", ["foyer", "space", "list"]);
    expect([failed, written]).toEqual([false, expect.stringContaining("Inbox")]);
  });

  it("say what's wrong, and what to do then", async () => {
    const { access_token } = await connectApp(alex);
    const refused = async (tool: string, ...words: string[]) => {
      const { failed, written } = await use(access_token, tool, words);
      expect(failed).toBe(true);
      return written;
    };

    expect(await refused("look", "item", "add", "Buy milk")).toBe(
      "That command changes something. Run it with the tool change.",
    );
    expect(await refused("change", "auth", "logout")).toContain("works only on a computer");
    expect(await refused("look", "item", "shwo")).toContain('The closest is "foyer item show"');
    expect(await refused("change", "line", "add", "--file", "plan.md")).toContain(
      "there are no files here",
    );
    expect(await refused("change", "line", "add", "--picture", "cake.jpg")).toContain(
      "there are no files here",
    );
    expect(await works(access_token)).toBe(true);
  });

  it("answer apps that speak the newest version of the protocol too", async () => {
    const { access_token } = await connectApp(alex);
    const answer = await sendNewestToConnector(access_token, "tools/list");
    expect((await answerOf<{ tools: object[] }>(answer)).tools).toHaveLength(3);
  });

  it("never change, and say so", async () => {
    const { access_token } = await connectApp(alex);

    const discovered = await sendNewestToConnector(access_token, "server/discover");

    const { capabilities } = await answerOf<{ capabilities: object }>(discovered);
    expect(capabilities).toEqual({ tools: { listChanged: false } });
  });

  it("don't keep an app waiting to hear that they changed", async () => {
    const { access_token } = await connectApp(alex);

    const answer = await sendNewestToConnector(access_token, "subscriptions/listen", {
      notifications: { toolsListChanged: true },
    });

    expect(await answer.text()).toContain('"resultType":"complete"');
  });
});
