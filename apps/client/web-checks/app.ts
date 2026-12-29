import { expect, type Locator, type Page } from "@playwright/test";
import { widths } from "../src/design/tokens";
import { member, signIn } from "./sign-in";

/** How long Expo's server may take to build the app the first time a check asks for it. */
export const bundleBuildTimeout = 120_000;

const timeToConnectAgain = 40_000;

/** Signs in, opens the app on Today, and fills the household with the made-up pages. Gives the
 *  page's connection, to cut and bring back. */
export async function openApp(page: Page): Promise<PageConnection> {
  const connection = await connectionOf(page);
  await signIn(page, member);
  await expect(titleOf(page, "Today")).toBeVisible({ timeout: bundleBuildTimeout });
  await addMadeUpPages(page);
  await expect.poll(() => changesWaiting(page), { timeout: 20_000 }).toBe(0);
  return connection;
}

/** How many changes wait on the page's device to be sent. */
export function changesWaiting(page: Page): Promise<number | undefined> {
  return page.evaluate(() => globalThis.foyerDocuments?.sync.state.waiting.count);
}

/** Fills the household with the made-up pages, from Today and back to it. */
export async function addMadeUpPages(page: Page) {
  await goTo(page, "Settings");
  await page.getByRole("button", { name: "Add made-up pages" }).click();
  await expect(page.getByRole("status")).toHaveText("The made-up pages are in the menu");
  await goTo(page, "Today");
  await page.reload();
  await expect(rowOf(page, "Pay the plumber")).toBeVisible();
}

/** Opens the page someone is on, titled `title`, again in a browser whose text is `size` large, where
 *  16 is usual. */
export async function reopenWithTextOf(page: Page, size: number, title: string) {
  const session = await page.context().newCDPSession(page);
  await session.send("Page.setFontSizes", { fontSizes: { standard: size } });
  await page.reload();
  await expect(titleOf(page, title)).toBeVisible();
  await untilNothingMoves(page);
}

/** The id of the item or the space `name`, which its address ends with. */
export async function idOf(page: Page, name: string): Promise<string> {
  const id = await page.evaluate((title) => {
    const items = globalThis.foyerDocuments?.sync.state.rows.item.values() ?? [];
    return [...items].find((item) => item.title === title)?.id;
  }, name);
  return id ?? "";
}

/** Opens the page of the item or the space `name` by its address, as in a tab of its own. */
export async function openAddressOf(page: Page, name: string) {
  await openAddress(page, await idOf(page, name));
}

/** Opens an address of the app in a tab that was never anywhere. */
export async function openAddress(page: Page, id: string) {
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.goto(`/${id}`);
}

/** A page's connection to the household. */
export type PageConnection = {
  goOffline(): Promise<void>;
  /** Lets the page connect again, when it next tries. */
  letThrough(): Promise<void>;
  comeBack(): Promise<void>;
};

/** Has the app go out of sight, as when someone goes to another tab or app, or come back. */
export async function setInSight(page: Page, inSight: boolean) {
  await page.evaluate(
    (visibilityState) => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: visibilityState,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    },
    inSight ? "visible" : "hidden",
  );
}

/** Takes hold of a page's connection to the household, before it opens the app. */
export async function connectionOf(page: Page): Promise<PageConnection> {
  let online = true;
  const drops: (() => Promise<void>)[] = [];
  const cutOff = "**/foyer.*/*";
  await page.routeWebSocket(/\/new\/sync/, (socket) => {
    if (!online) return socket.close();
    socket.connectToServer();
    drops.push(() => socket.close());
  });
  const connects = async (state: string, timeout = 10_000) => {
    const now = () => page.evaluate(() => globalThis.foyerDocuments?.sync.state.connection);
    await expect.poll(now, { timeout, intervals: [100] }).toBe(state);
  };
  const connection: PageConnection = {
    async goOffline() {
      online = false;
      await page.route(cutOff, (route) => route.abort());
      for (const drop of drops.splice(0)) await drop();
      await connects("lost");
    },
    async letThrough() {
      online = true;
      await page.unroute(cutOff);
    },
    async comeBack() {
      await connection.letThrough();
      await page.evaluate(() => globalThis.foyerDocuments?.sync.tryNow());
      await connects("open", timeToConnectAgain);
    },
  };
  return connection;
}

/** The title of the page someone is on. */
export function titleOf(page: Page, name: string) {
  return page.getByRole("heading", { level: 1, name, exact: true });
}

/** The first row on the page someone is on whose name starts with `name`, such as "Dentist" or
 *  "Dentist, 9:00 to 10:00". */
export function rowOf(page: Page, name: string) {
  return page.getByRole("link", { name: new RegExp(`^${name}`) }).first();
}

/** Puts the caret where a tap lands in the words of a line or a title that starts with `words`,
 *  far from both their ends. */
export async function tapIn(page: Page, words: string) {
  const field = await fieldOf(page, words);
  const box = await field.boundingBox();
  await page.touchscreen.tap((box?.x ?? 0) + 60, (box?.y ?? 0) + 12);
  await expect(page.locator("textarea:focus")).toHaveValue(new RegExp(`^${words}`));
}

/** Turns what someone is on into another type, such as "Task", with the tool that says what it is. */
export async function turnInto(page: Page, type: string) {
  await page.getByRole("button", { name: /^Type: / }).click();
  await page.getByRole("radio", { name: type, exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Type" })).toBeHidden();
}

/** The field of the line or the title that starts with `words` now. */
export async function fieldOf(page: Page, words: string): Promise<Locator> {
  const fields = page.getByRole("textbox");
  const at = async () => (await valuesOf(fields)).findLastIndex((value) => value.startsWith(words));
  await expect.poll(at, { intervals: [100] }).toBeGreaterThanOrEqual(0);
  return fields.nth(await at());
}

/** What the fields on the page say, in order. */
export async function valuesOf(fields: Locator): Promise<string[]> {
  return fields.evaluateAll((all) => all.map((each) => (each as HTMLTextAreaElement).value));
}

/** Whether the window shows pages in columns, side by side, as an iPad's does. */
export function hasColumns(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) >= widths.two;
}

/** The page `name`: the column it's in where there are columns, or else all there is. */
export function pageOf(page: Page, name: string): Locator {
  return hasColumns(page) ? page.getByRole("region", { name, exact: true }) : page.locator("body");
}

/** What closes the page `name`, which was opened from `above`. */
export function wayBackFrom(page: Page, name: string, above: string): Locator {
  const label = hasColumns(page) ? `Close ${name}` : `Back to ${above}`;
  return page.getByRole("button", { name: label }).first();
}

/** Where the page someone is on begins and ends across the window: the last column's edges where
 *  there are columns, or else the window's. */
export async function edgesOf(page: Page): Promise<{ left: number; right: number }> {
  if (!hasColumns(page)) return { left: 0, right: page.viewportSize()?.width ?? 0 };
  const box = await page.getByRole("region").last().boundingBox();
  return { left: box?.x ?? 0, right: (box?.x ?? 0) + (box?.width ?? 0) };
}

/** Stops typing: with the button that puts a phone's keyboard away, or with Escape in a column,
 *  which has none. */
export async function stopTyping(page: Page) {
  if (hasColumns(page)) await page.keyboard.press("Escape");
  else await page.getByRole("button", { name: "Stop typing" }).click();
  await expect(page.getByRole("toolbar", { name: "Tools" })).toBeHidden();
}

/** Moves the caret to the start or the end of the words of a line, with the keys that do so where the
 *  check runs. */
export async function moveCaretTo(page: Page, end: "start" | "end") {
  const isMac = process.platform === "darwin";
  const keys = isMac
    ? { start: "Meta+ArrowUp", end: "Meta+ArrowDown" }
    : { start: "Control+Home", end: "Control+End" };
  await page.keyboard.press(keys[end]);
}

/** Opens the menu, unless it's beside the pages with all its names. */
export async function openMenu(page: Page) {
  const open = page.getByRole("button", { name: "Open the menu" });
  if (hasColumns(page)) {
    await expect(menuOf(page)).toBeVisible();
    if (!(await open.isVisible())) return;
  }
  await open.click();
  await expect(closeMenuOf(page)).toBeVisible();
}

/** The menu, once it's open. */
export function menuOf(page: Page) {
  return page.getByRole("navigation", { name: "Menu" }).last();
}

/** What closes the menu, which shows only while it's open. */
export function closeMenuOf(page: Page) {
  return page.getByRole("button", { name: "Close the menu" });
}

/** Goes to a place by the menu. */
export async function goTo(page: Page, name: string) {
  await openMenu(page);
  await menuOf(page).getByRole("button", { name }).click();
  await expect(titleOf(page, name)).toBeVisible();
}

/** One finger on the page: where it goes down, where it moves to, and up again. */
export type Finger = {
  down(x: number, y: number): Promise<void>;
  /** Moves in as many steps as a slow finger would, and rests at the end. */
  slideTo(x: number, y: number): Promise<void>;
  /** Moves there quickly, without a rest at the end. */
  flickTo(x: number, y: number): Promise<void>;
  moveTo(x: number, y: number): Promise<void>;
  up(): Promise<void>;
};

/** Takes a finger to the page, which touches it as a real one does. */
export async function fingerOn(page: Page): Promise<Finger> {
  const session = await page.context().newCDPSession(page);
  let at = { x: 0, y: 0 };
  const touch = async (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) => {
    at = { x, y };
    const touchPoints = type === "touchEnd" ? [] : [at];
    await session.send("Input.dispatchTouchEvent", { type, touchPoints });
  };
  return {
    down: (x, y) => touch("touchStart", x, y),
    moveTo: (x, y) => touch("touchMove", x, y),
    up: () => touch("touchEnd"),
    async slideTo(x, y) {
      const from = at;
      const steps = 10;
      for (let step = 1; step <= steps; step++) {
        const part = step / steps;
        await touch("touchMove", from.x + (x - from.x) * part, from.y + (y - from.y) * part);
        await page.waitForTimeout(16);
      }
      await page.waitForTimeout(150);
      await touch("touchMove", x, y);
    },
    async flickTo(x, y) {
      const from = at;
      for (const part of [0.25, 0.5, 0.75, 1]) {
        await touch("touchMove", from.x + (x - from.x) * part, from.y + (y - from.y) * part);
        await page.waitForTimeout(10);
      }
    },
  };
}

/** Drags the row of the item `name` by the dots a mouse sees beside it, to the middle of `to` or to a
 *  point of the window. */
export async function dragByDots(
  page: Page,
  name: string,
  to: Locator | Point,
  whileHeld = async () => {},
) {
  const row = rowOf(page, name);
  await row.scrollIntoViewIfNeeded();
  await row.hover();
  const dots = page.locator("[data-dots]").last();
  await expect(dots).toBeVisible();
  await drag(page, await middleOf(dots), "x" in to ? to : await middleOf(to), whileHeld);
}

/** A point of the window. */
export type Point = { x: number; y: number };

/** Drags with a mouse from a point to another. */
export async function drag(page: Page, from: Point, to: Point, whileHeld = async () => {}) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await whileHeld();
  await page.mouse.up();
}

/** The middle of something on the page. */
export async function middleOf(thing: Locator): Promise<Point> {
  const box = await thing.boundingBox();
  if (!box) throw new Error(`There's no ${thing} on the screen.`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const framesStill = 20;

/** Waits until nothing on the page has moved for a while, but for what never stops. What follows a
 *  move or a scroll, such as a title fading into the bar, begins some frames after it, and they take
 *  longer on a busy computer. */
export async function untilNothingMoves(page: Page) {
  await page.evaluate(async (frames) => {
    const moves = () =>
      document.getAnimations().some(({ playState, id }) => playState === "running" && id !== "on");
    for (let still = 0; still < frames; still = moves() ? 0 : still + 1) {
      await new Promise(requestAnimationFrame);
    }
  }, framesStill);
}

/** The words of `thing` that a line breaks inside of. */
export async function brokenWords(thing: Locator): Promise<string[]> {
  return thing.evaluate((element) => {
    const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const broken: string[] = [];
    while (texts.nextNode()) {
      const text = texts.currentNode as Text;
      for (const { 0: word, index } of text.data.matchAll(/\S+/g)) {
        range.setStart(text, index);
        range.setEnd(text, index + word.length);
        if (new Set([...range.getClientRects()].map(({ top }) => top)).size > 1) broken.push(word);
      }
    }
    return broken;
  });
}

/** How many points what's in `thing` goes past its edges. */
export async function wordsPast(thing: Locator): Promise<number> {
  return thing.evaluate(({ scrollWidth, clientWidth, scrollHeight, clientHeight }) =>
    Math.max(scrollWidth - clientWidth, scrollHeight - clientHeight),
  );
}
