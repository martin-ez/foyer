import { reset, runInDurableObject } from "cloudflare:test";
import { env, withEnv } from "cloudflare:workers";
import { create, toBinary } from "@bufbuild/protobuf";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import { Code, createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { newId } from "@foyer/shared";
import { LoginState } from "@foyer/shared/gen/foyer/api/v1/auth_pb";
import { PullSchema } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { UsageService } from "@foyer/shared/gen/foyer/documents/v1/usage_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { insert } from "../src/act";
import { type Acting, codesAtOnce, connectionsShare } from "../src/connections";
import { migrate } from "../src/migrations";
import { hashSecret } from "../src/secrets";
import { SignIns } from "../src/sign-ins";
import {
  backendUrl,
  captureClient,
  requestBackend,
  sessionClient,
  whileMembersAre,
} from "./backend";
import { askForCopy, emptyBucket, loadCopy, rowsOf } from "./copies";
import { runAlarm, theStore } from "./device";
import { work } from "./google";
import { type SignedIn, signIn } from "./open-app";
import { program, refusalOf, settings } from "./programs";

const minute = 60_000;
const day = 24 * 60 * minute;
const now = Date.UTC(2054, 11, 22, 9);
const timeZone = "Europe/Madrid";

const lastStorageChangeBeforeAppsSignedIn = 14;

let alex: SignedIn;
let sam: SignedIn;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now });
  alex = await signIn("member@example.com");
  sam = await signIn("housemate@example.com");
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await emptyBucket();
  await reset();
});

const codeOf = async (call: Promise<unknown>) => (await refusalOf(call))?.code ?? null;

async function connect(member: SignedIn, name = "Sam’s laptop"): Promise<string> {
  const { key, code } = await program().startLogin({ name });
  await settings(member.token).approveCode({ code, timeZone });
  return key;
}

const connectionsOf = async ({ token }: SignedIn) =>
  (await settings(token).listConnections({})).connections;

const namesOf = async (member: SignedIn) => (await connectionsOf(member)).map(({ name }) => name);

const works = async (key: string) => (await codeOf(program(key).getStatus({}))) === null;

function asProgram<Answer>(key: string, call: (as: Acting) => Answer) {
  return runInDurableObject(theStore(), (_, { storage, id }) =>
    new SignIns(storage, id.toString()).connections.act(key, call),
  );
}

describe("connecting a program", () => {
  it("shows a code and the page where a member types it", async () => {
    const login = await program().startLogin({ name: " Sam’s laptop " });

    expect(login.code).toMatch(/^[BCDFGHJ-NP-TV-XZ]{4}-[BCDFGHJ-NP-TV-XZ]{4}$/);
    expect(login.address).toBe(`${backendUrl}/connect`);
    expect(login.addressWithCode).toBe(`${backendUrl}/connect?code=${login.code}`);
    expect(login.expiresAt && timestampMs(login.expiresAt)).toBe(now + 10 * minute);
    expect(await settings(alex.token).lookUpCode({ code: login.code })).toMatchObject({
      name: "Sam’s laptop",
      code: login.code,
    });
  });

  it("gives its key no access until a member approves its code", async () => {
    const { key, code } = await program().startLogin({ name: "Sam’s laptop" });

    expect((await program().finishLogin({ key })).state).toBe(LoginState.WAITING);
    expect(await works(key)).toBe(false);

    await settings(sam.token).approveCode({ code, timeZone });

    expect(await program().finishLogin({ key })).toMatchObject({
      state: LoginState.CONNECTED,
      member: { id: sam.memberId, name: "housemate" },
    });
    expect(await program(key).getStatus({})).toMatchObject({
      member: { id: sam.memberId, name: "housemate" },
      connectionName: "Sam’s laptop",
      timeZone,
    });
  });

  it("tells it again when its answer was lost", async () => {
    const key = await connect(alex);
    await program().finishLogin({ key });
    expect((await program().finishLogin({ key })).state).toBe(LoginState.CONNECTED);
  });

  it("takes the code as people type it", async () => {
    const { key, code } = await program().startLogin({ name: "Sam’s laptop" });
    const typed = code.toLowerCase().replace("-", " ");
    await settings(alex.token).approveCode({ code: typed, timeZone });
    expect(await works(key)).toBe(true);
  });

  it("tells it when a member turns it down, and its code stops working", async () => {
    const { key, code } = await program().startLogin({ name: "Sam’s laptop" });

    await settings(alex.token).declineCode({ code });

    expect(await codeOf(settings(alex.token).approveCode({ code, timeZone }))).toBe(Code.NotFound);
    expect((await program().finishLogin({ key })).state).toBe(LoginState.DECLINED);
    expect(await works(key)).toBe(false);
    expect(await connectionsOf(alex)).toEqual([]);
  });

  it("takes a code once", async () => {
    const { code } = await program().startLogin({ name: "Sam’s laptop" });
    await settings(alex.token).approveCode({ code, timeZone });

    const refusals = await Promise.all([
      refusalOf(settings(sam.token).lookUpCode({ code })),
      refusalOf(settings(sam.token).approveCode({ code, timeZone })),
      refusalOf(settings(sam.token).declineCode({ code })),
    ]);

    const message = "That code doesn't work any more. A code lasts 10 minutes and works once.";
    expect(refusals).toEqual(Array(3).fill({ code: Code.NotFound, message }));
    expect(await connectionsOf(sam)).toEqual([]);
  });

  it("takes a code for 10 minutes", async () => {
    const [first, second] = [
      await program().startLogin({ name: "In time" }),
      await program().startLogin({ name: "Too late" }),
    ];
    vi.setSystemTime(now + 10 * minute - 1);
    expect(
      await codeOf(settings(alex.token).approveCode({ code: first.code, timeZone })),
    ).toBeNull();
    vi.setSystemTime(now + 10 * minute);

    expect(await codeOf(settings(alex.token).approveCode({ code: second.code, timeZone }))).toBe(
      Code.NotFound,
    );
    expect(await codeOf(program().finishLogin({ key: second.key }))).toBe(Code.NotFound);
    expect(await namesOf(alex)).toEqual(["In time"]);
  });

  it("lets only so many programs wait at once, and more once their codes ended", async () => {
    for (let asked = 0; asked < codesAtOnce; asked++) await program().startLogin({ name: "One" });

    expect(await refusalOf(program().startLogin({ name: "One more" }))).toEqual({
      code: Code.ResourceExhausted,
      message: "Too many computers are waiting to connect. Try again in 10 minutes.",
    });
    vi.setSystemTime(now + 10 * minute);
    expect(await codeOf(program().startLogin({ name: "One more" }))).toBeNull();
  });

  it.each([
    ["blank", "  "],
    ["long", "x".repeat(61)],
    ["broken over two lines", "Sam’s laptop\nis safe"],
  ])("refuses a name that is %s", async (_, name) => {
    expect(await codeOf(program().startLogin({ name }))).toBe(Code.InvalidArgument);
    expect(await codeOf(settings(alex.token).makeKey({ name, timeZone }))).toBe(
      Code.InvalidArgument,
    );
  });

  it("refuses a time zone that isn't one", async () => {
    const { code } = await program().startLogin({ name: "Sam’s laptop" });
    const mars = { code, name: "Sam’s laptop", timeZone: "Mars/Base" };
    expect(await codeOf(settings(alex.token).approveCode(mars))).toBe(Code.InvalidArgument);
    expect(await codeOf(settings(alex.token).makeKey(mars))).toBe(Code.InvalidArgument);
  });

  it("makes a key at once for a program that can't show a code", async () => {
    const { key, connection } = await settings(alex.token).makeKey({ name: "Cloud", timeZone });

    expect(key).toMatch(/^foyer_[\w-]{43}$/);
    expect(await connectionsOf(alex)).toEqual([connection]);
    expect((await program(key).getStatus({})).connectionName).toBe("Cloud");
  });

  it("answers plain JSON, as scripts send it", async () => {
    const key = await connect(alex);

    const answer = await requestBackend(`${backendUrl}/foyer.api.v1.AuthService/GetStatus`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: "{}",
    });

    expect(await answer.json()).toEqual({
      member: { id: alex.memberId, name: "member" },
      connectionName: "Sam’s laptop",
      timeZone,
      connectedAt: "2054-12-22T09:00:00Z",
    });
  });
});

describe("a member's connections", () => {
  it("are theirs alone", async () => {
    const key = await connect(alex);
    const [connection] = await connectionsOf(alex);
    const id = connection?.id ?? "";

    expect(await connectionsOf(sam)).toEqual([]);
    await settings(sam.token).removeConnection({ id });
    expect(await works(key)).toBe(true);
    await settings(alex.token).removeConnection({ id });
    expect(await codeOf(settings(sam.token).restoreConnection({ id }))).toBe(Code.NotFound);
    expect(await works(key)).toBe(false);
  });

  it("come last used first, with when that was, and the removed ones last", async () => {
    const keys = [];
    for (const name of ["Old", "Laptop", "Never", "Script"]) {
      vi.setSystemTime(Date.now() + minute);
      keys.push(await connect(alex, name));
    }
    const [old = "", laptop = "", , script = ""] = keys;
    for (const key of [script, laptop, old]) {
      vi.setSystemTime(Date.now() + minute);
      await program(key).getStatus({});
    }
    const usedAt = Date.now();
    vi.setSystemTime(usedAt + minute - 1);
    await program(old).getStatus({});
    await program(laptop).logout({});

    const connections = await connectionsOf(alex);

    expect(connections.map(({ name }) => name)).toEqual(["Old", "Script", "Never", "Laptop"]);
    const [first, , never, removed] = connections;
    expect(first?.lastUsedAt && timestampMs(first.lastUsedAt)).toBe(usedAt);
    expect(first?.removedAt).toBeUndefined();
    expect(never?.lastUsedAt).toBeUndefined();
    expect(removed?.erasedAt && timestampMs(removed.erasedAt)).toBe(Date.now() + 30 * day);
  });

  it("are never sent to any device", async () => {
    await connect(alex, "A name of its own");
    const everything = toBinary(PullSchema, create(PullSchema));
    const sent = new TextDecoder().decode(await theStore().pull(alex.memberId, everything));
    expect(sent).toContain("housemate");
    expect(sent).not.toContain("A name of its own");
  });

  it("are managed only by whoever is signed in", async () => {
    const calls = (secret?: string) => [
      codeOf(settings(secret).listConnections({})),
      codeOf(settings(secret).makeKey({ name: "Another", timeZone })),
      codeOf(settings(secret).removeConnection({ id: newId() })),
      codeOf(settings(secret).restoreConnection({ id: newId() })),
      codeOf(settings(secret).lookUpCode({ code: "KTRW-PLXN" })),
      codeOf(settings(secret).approveCode({ code: "KTRW-PLXN", timeZone })),
      codeOf(settings(secret).declineCode({ code: "KTRW-PLXN" })),
    ];
    const key = await connect(alex);
    const none = Array(7).fill(Code.Unauthenticated);

    expect(await Promise.all(calls())).toEqual(none);
    expect(await Promise.all(calls(key))).toEqual(none);
    expect(await namesOf(alex)).toEqual(["Sam’s laptop"]);
  });
});

describe("a connection's key", () => {
  it("can't touch the Shortcut's key, or be used as a session or as one", async () => {
    const key = await connect(alex);
    const bearer = { headers: { Authorization: `Bearer ${key}` } };

    expect(
      await Promise.all([
        codeOf(captureClient().makeKey({}, bearer)),
        codeOf(captureClient().removeKey({}, bearer)),
        codeOf(captureClient().capture({ title: "Call the plumber" }, bearer)),
        codeOf(sessionClient().getSession({}, bearer)),
      ]),
    ).toEqual(Array(4).fill(Code.Unauthenticated));
  });

  it("is the only thing a program's calls take: no session, and nothing made up", async () => {
    const refused = {
      code: Code.Unauthenticated,
      message:
        "This key doesn't work. It was removed, wasn't used for 90 days, or its member left the household.",
    };
    expect(await refusalOf(program(alex.token).getStatus({}))).toEqual(refused);
    expect(await refusalOf(program("foyer_made-up").logout({}))).toEqual(refused);
    expect(await refusalOf(program().getStatus({}))).toEqual({
      code: Code.Unauthenticated,
      message: "This call carries no key.",
    });
  });

  it("stops when its member removes it, and works again if they take that back", async () => {
    const [key, other] = [await connect(alex), await connect(alex, "Other")];
    const id = (await connectionsOf(alex)).find(({ name }) => name === "Sam’s laptop")?.id ?? "";

    await settings(alex.token).removeConnection({ id });
    expect([await works(key), await works(other)]).toEqual([false, true]);
    expect(await codeOf(program().finishLogin({ key }))).toBe(Code.NotFound);

    await settings(alex.token).restoreConnection({ id });
    expect(await works(key)).toBe(true);
  });

  it("stops when the program logs out", async () => {
    const key = await connect(alex);
    expect((await program(key).logout({})).connectionName).toBe("Sam’s laptop");
    expect(await works(key)).toBe(false);
  });

  it("can't be brought back 30 days after it's removed", async () => {
    await program(await connect(alex)).logout({});
    const [removed] = await connectionsOf(alex);
    vi.setSystemTime(now + 30 * day);

    expect(await runAlarm()).toBe(true);

    expect(await connectionsOf(alex)).toEqual([]);
    expect(await codeOf(settings(alex.token).restoreConnection({ id: removed?.id }))).toBe(
      Code.NotFound,
    );
  });

  it("stops after 90 days without use", async () => {
    const [used, unused] = [await connect(alex, "Used"), await connect(alex, "Unused")];
    vi.setSystemTime(now + 89 * day);
    expect(await works(used)).toBe(true);
    vi.setSystemTime(now + 90 * day);

    expect([await works(used), await works(unused)]).toEqual([true, false]);
    expect(await namesOf(await signIn("member@example.com"))).toEqual(["Used"]);
  });

  it("isn't brought back by taking back its removal once it's 90 days unused", async () => {
    const key = await connect(alex);
    vi.setSystemTime(now + 80 * day);
    const id = (await connectionsOf(alex))[0]?.id;
    await settings(alex.token).removeConnection({ id });
    vi.setSystemTime(now + 95 * day);

    expect(await codeOf(settings(alex.token).restoreConnection({ id }))).toBe(Code.NotFound);
    expect(await works(key)).toBe(false);
  });

  it("stops at once, for good, when its member's email leaves the allowlist", async () => {
    const [alexs, sams] = [await connect(alex), await connect(sam)];

    await runInDurableObject(theStore(), (store) =>
      withEnv({ ...env, HOUSEHOLD_MEMBERS: '["housemate@example.com"]' }, async () => {
        expect(await store.connectionStatus(alexs)).toEqual({ is: "unauthenticated" });
        expect(await store.connectionStatus(sams)).toMatchObject({ is: "done" });
      }),
    );

    expect([await works(alexs), await works(sams)]).toEqual([false, true]);
  });

  it.each([
    ["is missing", ""],
    ["is malformed", "member@example.com"],
    ["is empty", "[]"],
  ])("can't be used while the allowlist %s, and works once it's right", async (_, members) => {
    vi.spyOn(console, "error").mockReturnValue();
    const key = await connect(alex);

    const meanwhile = await whileMembersAre(members, async () => [
      await refusalOf(program(key).getStatus({})),
      await refusalOf(program(key).logout({})),
      await refusalOf(program().finishLogin({ key })),
    ]);

    const cannotBeReached = {
      code: Code.Unavailable,
      message: "The household can't be reached right now.",
    };
    expect(meanwhile).toEqual(Array(3).fill(cannotBeReached));
    expect(await works(key)).toBe(true);
  });

  it("stops when the household is rolled back, as do the codes that wait", async () => {
    const key = await connect(alex);
    const { code } = await program().startLogin({ name: "Waiting" });

    await theStore().startNewGeneration();

    expect(await works(key)).toBe(false);
    expect(await connectionsOf(alex)).toEqual([]);
    expect(await codeOf(settings(alex.token).lookUpCode({ code }))).toBe(Code.NotFound);
  });

  it("stops when a copy that has it is loaded", async () => {
    const key = await connect(alex);
    await askForCopy({ start: true });
    await work();
    const [copy = ""] = await theStore().copies();
    expect(await rowsOf(copy, "connections")).toHaveLength(1);

    await loadCopy(copy);

    expect(await works(key)).toBe(false);
    expect(await connectionsOf(await signIn("member@example.com"))).toEqual([]);
  });

  it("goes on working when it was kept before apps could sign in", async () => {
    const key = "foyer_kept-before";
    const keyHash = await hashSecret(key);

    const acted = await runInDurableObject(theStore(), async (_, { storage, id }) => {
      const { sql } = storage;
      const people = ["members", "sign_ins"].map(
        (table) => [table, sql.exec(`SELECT * FROM ${table}`).toArray()] as const,
      );
      await storage.deleteAll();
      migrate(storage, lastStorageChangeBeforeAppsSignedIn);
      for (const [table, rows] of people) for (const row of rows) insert(sql, table, row);
      insert(sql, "connections", {
        ...{ id: newId(), member_id: alex.memberId, name: "Kept", key_hash: keyHash },
        ...{ time_zone: timeZone, created_at: now },
      });
      migrate(storage);
      const { connections } = new SignIns(storage, id.toString());
      return connections.act(key, ({ member, connection }) => [member.id, connection.name]);
    });

    expect(acted).toEqual({ is: "done", answer: [alex.memberId, "Kept"] });
  });

  it("is kept only as its hash", async () => {
    const key = await connect(alex);
    const waiting = await program().startLogin({ name: "Waiting" });
    const stored = await runInDurableObject(theStore(), (_, { storage: { sql } }) =>
      JSON.stringify(
        ["connections", "connection_keys", "connection_requests"].map((table) =>
          sql.exec(`SELECT * FROM ${table}`).toArray(),
        ),
      ),
    );
    expect(stored).toContain("Waiting");
    expect(stored).not.toContain(key.slice("foyer_".length));
    expect(stored).not.toContain(waiting.key.slice("foyer_".length));
  });
});

describe("the connections' share of the day", () => {
  const numbered = "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)";

  async function use(key: string, part: keyof typeof connectionsShare): Promise<void> {
    if (part === "requests") {
      await runInDurableObject(theStore(), async (store) => {
        for (let made = 0; made < connectionsShare.requests; made++) {
          await store.connectionStatus(key);
        }
      });
      return;
    }
    await asProgram(key, ({ storage: { sql } }) => {
      sql.exec("CREATE TABLE things (i INTEGER PRIMARY KEY)");
      if (part === "written") {
        sql.exec(`${numbered} INSERT INTO things SELECT i FROM n`, connectionsShare.written);
        return;
      }
      sql.exec(`${numbered} INSERT INTO things SELECT i FROM n`, 1000);
      sql.exec("SELECT count(*) FROM things a, things b WHERE a.i + b.i > 0").toArray();
    });
  }

  it.each(["requests", "written", "read"] as const)(
    "ends for all of them once their %s run out, until midnight UTC",
    async (part) => {
      const [alexs, sams] = [await connect(alex), await connect(sam)];
      await use(alexs, part);

      expect(await refusalOf(program(sams).getStatus({}))).toEqual({
        code: Code.ResourceExhausted,
        message:
          "The programs connected to Foyer have used up their share of today. It starts again at 01:00.",
      });
      expect(await codeOf(program(alexs).logout({}))).toBe(Code.ResourceExhausted);
      vi.setSystemTime(Date.UTC(2054, 11, 23));
      expect(await works(sams)).toBe(true);
    },
  );

  it("says how many seconds are left to whoever reads only headers", async () => {
    const key = await connect(alex);
    await use(key, "written");

    const answer = await requestBackend(`${backendUrl}/foyer.api.v1.AuthService/GetStatus`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: "{}",
    });

    expect(answer.status).toBe(429);
    expect(answer.headers.get("Retry-After")).toBe(String(15 * 60 * 60));
  });

  it("leaves members' own calls alone, such as removing the connection that used it", async () => {
    const key = await connect(alex);
    await use(key, "written");
    const [connection] = await connectionsOf(alex);

    await settings(alex.token).removeConnection({ id: connection?.id });

    expect(await codeOf(program(key).getStatus({}))).toBe(Code.Unauthenticated);
  });

  it("isn't used by keys that don't work, or once it's all used", async () => {
    const key = await connect(alex);
    await program("foyer_made-up")
      .getStatus({})
      .catch(() => {});
    expect((await theStore().ownUse()).connections.requests).toBe(0);

    await use(key, "written");
    const { connections } = await theStore().ownUse();
    await program(key)
      .getStatus({})
      .catch(() => {});
    expect((await theStore().ownUse()).connections).toEqual(connections);
  });

  it("counts what a refused call used too", async () => {
    const key = await connect(alex);
    const call = asProgram(key, ({ storage: { sql } }) => {
      sql.exec("CREATE TABLE things (i INTEGER PRIMARY KEY)");
      sql.exec("INSERT INTO things VALUES (1), (2), (3)");
      throw new Error("Refused");
    });
    await expect(call).rejects.toThrow("Refused");

    expect((await theStore().ownUse()).connections).toMatchObject({ requests: 1 });
    expect((await theStore().ownUse()).connections.written).toBeGreaterThan(3);
  });

  it("is shown in Usage by whichever part is closest to its limit", async () => {
    const usage = createClient(
      UsageService,
      createConnectTransport({
        baseUrl: backendUrl,
        fetch: (input, init) => requestBackend(input.toString(), init),
      }),
    );
    const shown = async () => {
      const bearer = { headers: { Authorization: `Bearer ${sam.token}` } };
      const { connections } = await usage.getUsage({}, bearer);
      return connections && [Number(connections.used), Number(connections.limit)];
    };
    expect(await shown()).toEqual([0, connectionsShare.requests]);

    const key = await connect(alex);
    for (let made = 0; made < 3; made++) await program(key).getStatus({});
    expect(await shown()).toEqual([3, connectionsShare.requests]);

    await use(key, "written");
    const [used, limit] = (await shown()) ?? [];
    expect(limit).toBe(connectionsShare.written);
    expect(used).toBeGreaterThanOrEqual(connectionsShare.written);
  });
});
