import { newAppAddress, newId } from "@foyer/shared/documents";
import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "../browser";
import { housemate, member, signIn } from "../sign-in";
import { bundleBuildTimeout, titleOf } from "./new-app";

const timeToConnectAgain = 40_000;

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

type Change = { case: string; value: object };

async function household(page: Page) {
  let online = true;
  const drops: (() => Promise<void>)[] = [];
  const cutOff = "**/foyer.*/*";
  await page.routeWebSocket(/\/new\/sync/, (socket) => {
    if (!online) return socket.close();
    socket.connectToServer();
    drops.push(() => socket.close());
  });
  return {
    async goOffline() {
      online = false;
      await page.route(cutOff, (route) => route.abort());
      for (const drop of drops.splice(0)) await drop();
      await shows(page, "connection", "lost");
    },
    async letThrough() {
      online = true;
      await page.unroute(cutOff);
    },
    async comeBack() {
      await this.letThrough();
      await page.evaluate(() => globalThis.foyerDocuments?.sync.tryNow());
      await shows(page, "connection", "open", timeToConnectAgain);
    },
  };
}

function look(page: Page) {
  return page.evaluate(() => {
    const state = globalThis.foyerDocuments?.sync.state;
    if (!state) return null;
    return {
      loaded: state.loaded,
      connection: state.connection,
      waiting: state.waiting.count,
      lines: [...state.rows.line.values()].map(({ text }) => text).sort(),
      pictures: [...state.pictures.values()],
    };
  });
}

type Look = NonNullable<Awaited<ReturnType<typeof look>>>;

async function shows<K extends keyof Look>(page: Page, what: K, value: Look[K], timeout = 10_000) {
  await expect
    .poll(async () => (await look(page))?.[what], { timeout, intervals: [100] })
    .toEqual(value);
}

async function openNewApp(page: Page) {
  await page.goto(newAppAddress);
  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
  await shows(page, "loaded", true);
}

async function make(page: Page, ...changes: Change[]) {
  const made = await page.evaluate(
    (values) => globalThis.foyerDocuments?.sync.make(...(values as never[])),
    changes,
  );
  expect(made).toBe(true);
}

async function addLine(page: Page, parentId: string, text: string) {
  const value = { lineId: newId(), parentId, position: "", kind: 1, text, budgetKind: 0 };
  await make(page, { case: "lineCreate", value });
}

async function signedInWithASpace(page: Page): Promise<string> {
  await signIn(page, member, newAppAddress);
  await openNewApp(page);
  await shows(page, "connection", "open");
  const spaceId = newId();
  const value = { spaceId, name: "Home", colour: "moss", icon: "", position: "" };
  await make(page, { case: "spaceCreate", value });
  await addLine(page, spaceId, "Milk");
  await shows(page, "waiting", 0);
  return spaceId;
}

function databases(page: Page) {
  return page.evaluate(async () => {
    const all = await indexedDB.databases();
    return all.map(({ name = "" }) => name).filter((name) => name.startsWith("foyer-documents-"));
  });
}

test("opens without a connection with all it had, and sends what was added once it's back", {
  tag: oneViewport,
}, async ({ page }) => {
  const connection = await household(page);
  const spaceId = await signedInWithASpace(page);
  await connection.goOffline();
  await addLine(page, spaceId, "Eggs");

  await page.reload();
  await shows(page, "loaded", true, bundleBuildTimeout);

  expect(await look(page)).toMatchObject({ lines: ["Eggs", "Milk"], waiting: 1 });
  await connection.comeBack();
  await shows(page, "waiting", 0);
  const other = await page.context().newPage();
  await openNewApp(other);
  await shows(other, "lines", ["Eggs", "Milk"]);
});

test("another tab sends what a tab couldn't, but only once that tab closes", {
  tag: oneViewport,
}, async ({ page, context }) => {
  const connection = await household(page);
  const spaceId = await signedInWithASpace(page);
  await connection.goOffline();
  await addLine(page, spaceId, "Eggs");
  const second = await context.newPage();
  await openNewApp(second);
  await shows(second, "connection", "open");
  await shows(second, "lines", ["Milk"]);

  await page.close();
  await second.reload();
  await openNewApp(second);

  await shows(second, "lines", ["Eggs", "Milk"]);
  await shows(second, "waiting", 0);
});

test("a picture added offline waits with its files, and is sent after a reload", {
  tag: oneViewport,
}, async ({ page }) => {
  const connection = await household(page);
  const spaceId = await signedInWithASpace(page);
  await connection.goOffline();
  const [pictureId, lineId] = [newId(), newId()];
  await page.evaluate(
    async (ids) => {
      const canvas = new OffscreenCanvas(8, 8);
      canvas.getContext("2d")?.fillRect(0, 0, 8, 8);
      const blob = await canvas.convertToBlob({ type: "image/jpeg" });
      const jpeg = new Uint8Array(await blob.arrayBuffer());
      const files = { pictureId: ids.pictureId, picture: jpeg, thumbnail: jpeg };
      const value = {
        lineId: ids.lineId,
        parentId: ids.spaceId,
        position: "",
        kind: 6,
        text: "",
        budgetKind: 0,
        picture: { pictureId: ids.pictureId, width: 8, height: 8 },
      };
      const picture = { case: "lineCreate", value } as never;
      globalThis.foyerDocuments?.sync.makePicture(files, picture);
    },
    { pictureId, lineId, spaceId },
  );
  await page.reload();
  await shows(page, "loaded", true, bundleBuildTimeout);
  await shows(page, "pictures", ["waiting"]);

  await connection.comeBack();

  await shows(page, "waiting", 0);
  await shows(page, "pictures", []);
  const file = await page.request.get(`/new/pictures/${pictureId}/thumbnail`);
  expect(file.headers()["content-type"]).toBe("image/jpeg");
});

test("signing out forgets everything the browser held", { tag: oneViewport }, async ({ page }) => {
  await signedInWithASpace(page);
  expect(await databases(page)).toHaveLength(1);

  await page.evaluate(() => globalThis.foyerDocuments?.signOut());

  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  expect(await databases(page)).toEqual([]);
});

test("a session that ends elsewhere leaves only what wasn't sent, until its member is back", {
  tag: oneViewport,
}, async ({ page }) => {
  const connection = await household(page);
  const spaceId = await signedInWithASpace(page);
  await connection.goOffline();
  await addLine(page, spaceId, "Eggs");
  await page.request.post("/foyer.session.v1.SessionService/SignOut", { data: {} });

  await connection.letThrough();
  await page.reload();
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible({
    timeout: bundleBuildTimeout,
  });
  await signIn(page, member, newAppAddress);
  await openNewApp(page);

  await shows(page, "lines", ["Eggs", "Milk"]);
  await shows(page, "waiting", 0);
});

test("someone else signing in on the browser neither sees nor sends what its last member did", {
  tag: oneViewport,
}, async ({ page }) => {
  const connection = await household(page);
  const spaceId = await signedInWithASpace(page);
  await connection.goOffline();
  await addLine(page, spaceId, "Eggs");
  await connection.letThrough();

  await signIn(page, housemate, newAppAddress);
  await openNewApp(page);
  await shows(page, "connection", "open");
  expect(await look(page)).toMatchObject({ lines: [], waiting: 0 });

  await signIn(page, member, newAppAddress);
  await openNewApp(page);
  await shows(page, "lines", ["Eggs", "Milk"]);
  await shows(page, "waiting", 0);
});
