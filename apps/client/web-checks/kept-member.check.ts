import { create, toBinary } from "@bufbuild/protobuf";
import { timestampNow } from "@bufbuild/protobuf/wkt";
import { newId } from "@foyer/shared";
import { type Member, MemberSchema } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { ChangeSchema } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { expect, type Page, test } from "@playwright/test";
import { oneViewport } from "./browser";
import { card, showAllCards } from "./moving";
import { checksHousehold, housemate, signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import { bundleBuildTimeout, createSpace, openApp, viewTitle } from "./tasks";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

const getSession = "**/foyer.session.v1.SessionService/GetSession";

async function signedInMember(page: Page): Promise<Member> {
  const answer = await page.request.post("/foyer.session.v1.SessionService/GetSession", {
    data: {},
  });
  return create(MemberSchema, (await answer.json()).member);
}

async function withTheAppClosed(page: Page, change: () => Promise<void>) {
  await page.goto("/manifest.webmanifest");
  await change();
  await page.goto("/");
}

async function signedInStoreHolds(page: Page, kept: { member: number[]; spaces: number[][] }) {
  await withTheAppClosed(page, () =>
    page.evaluate(async ({ member, spaces }) => {
      const open = indexedDB.open("foyer");
      const db = await new Promise<IDBDatabase>((resolve) => {
        open.onsuccess = () => resolve(open.result);
      });
      const transaction = db.transaction("signed-in", "readwrite");
      transaction
        .objectStore("signed-in")
        .put(
          { member: new Uint8Array(member), spaces: spaces.map((space) => new Uint8Array(space)) },
          "member",
        );
      await new Promise((resolve) => {
        transaction.oncomplete = resolve;
      });
      db.close();
    }, kept),
  );
}

const unreadable = [0xff, 0xff, 0xff];

test("upgrades the database the version before kept, sending its unsent changes and keeping the member", {
  tag: oneViewport,
}, async ({ page }) => {
  await openApp(page);
  const memberId = (await signedInMember(page)).id;
  const change = create(ChangeSchema, {
    changeId: newId(),
    at: timestampNow(),
    change: {
      case: "spaceCreate",
      value: { spaceId: newId(), kind: SpaceKind.SHARED, name: "Garden" },
    },
  });
  const kept = {
    changeId: change.changeId,
    encoded: [...toBinary(ChangeSchema, change)],
    describe: "adding the space “Garden”",
    memberId,
  };

  await withTheAppClosed(page, () =>
    page.evaluate(async (unsent) => {
      const finished = (request: IDBRequest) =>
        new Promise((resolve) => {
          request.onsuccess = () => resolve(request.result);
        });
      await finished(indexedDB.deleteDatabase("foyer"));
      const open = indexedDB.open("foyer", 1);
      open.onupgradeneeded = () => {
        const store = open.result.createObjectStore("unsent-changes", { autoIncrement: true });
        store.createIndex("memberId", "memberId");
        store.createIndex("changeId", "changeId");
      };
      const db = (await finished(open)) as IDBDatabase;
      const transaction = db.transaction("unsent-changes", "readwrite");
      transaction.objectStore("unsent-changes").add({
        ...unsent,
        encoded: new Uint8Array(unsent.encoded),
      });
      await new Promise((resolve) => {
        transaction.oncomplete = resolve;
      });
      db.close();
    }, kept),
  );

  await upToDate(page);
  await saved(page);
  await showAllCards(page);
  await expect(card(page, "Garden")).toBeVisible();
  await page.route(getSession, (route) => route.abort());
  await page.reload();
  await expect(viewTitle(page)).toHaveText("Today");
});

test("never writes a tab's spaces over those kept for the member signed in on the browser since", {
  tag: oneViewport,
}, async ({ page, context }) => {
  await openApp(page);
  const theirs = await context.newPage();
  await signIn(theirs, housemate);
  await upToDate(theirs);
  await createSpace(theirs, "Garden", "personal");

  await createSpace(page, "Diary", "personal");
  await theirs.routeWebSocket(/\/sync$/, () => {});
  await theirs.reload();

  await showAllCards(theirs);
  await expect(card(theirs, "Garden")).toBeVisible();
});

test("reloads once into the member signed in since, when the browser still keeps the one before", {
  tag: oneViewport,
}, async ({ page }) => {
  await openApp(page);
  await page.request.get(
    `/auth/dev?email=${encodeURIComponent(housemate)}&household=${checksHousehold()}`,
  );
  await page.route(getSession, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await route.continue();
  });
  let loads = 0;
  page.on("load", () => {
    loads += 1;
  });

  await page.reload();

  await expect.poll(() => loads).toBe(2);
  await upToDate(page);
  await showAllCards(page);
  await page.getByRole("button", { name: "Account" }).click();
  await expect(page.getByText("Signed in as housemate")).toBeVisible();
  expect(loads).toBe(2);
});

test("opens as if nothing were kept when the member or the spaces it kept can't be read", {
  tag: oneViewport,
}, async ({ page }) => {
  await openApp(page);
  const member = [...toBinary(MemberSchema, await signedInMember(page))];

  await signedInStoreHolds(page, { member: unreadable, spaces: [] });
  await upToDate(page);
  await signedInStoreHolds(page, { member, spaces: [unreadable] });
  await upToDate(page);

  await showAllCards(page);
  await expect(card(page, "Inbox")).toBeVisible();
});
