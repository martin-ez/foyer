import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const out = process.env.TRIAL_OUT ?? "android-trial/out";
mkdirSync(out, { recursive: true });
const adb = (...args) => execFileSync("adb", args, { maxBuffer: 1 << 28 });
const shell = (command) => adb("shell", command).toString();
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const picture = (name) => writeFileSync(`${out}/${name}.png`, adb("exec-out", "screencap", "-p"));
const keyboardShown = () => /mInputShown=true/.test(shell("dumpsys input_method"));
const until = async (what, look, tries = 60) => {
  for (let i = 0; i < tries; i++) {
    if (await look()) return true;
    await wait(500);
  }
  console.log(`never: ${what}`);
  return false;
};
const touch = (every, points) =>
  shell(
    `CLASSPATH=/data/local/tmp/keys.dex app_process / Keys ${every} ${points.map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).join(" ")}`,
  ).trim();

const [wide, tall] = shell("wm size")
  .match(/(\d+)x(\d+)/)
  .slice(1)
  .map(Number);
console.log(`screen ${wide}x${tall}, Android ${shell("getprop ro.build.version.release").trim()}`);
console.log(shell("dumpsys package com.android.chrome | grep versionName | head -1").trim());
console.log(
  shell("dumpsys package com.google.android.inputmethod.latin | grep versionName | head -1").trim(),
);
console.log(shell("settings get secure default_input_method").trim());

let browser;
let context;

async function openChrome() {
  await browser?.close().catch(() => {});
  shell("am start -n com.android.chrome/com.google.android.apps.chrome.Main -d about:blank");
  await wait(6000);
  adb("forward", "tcp:9222", "localabstract:chrome_devtools_remote");
  browser = await chromium.connectOverCDP("http://localhost:9222");
  [context] = browser.contexts();
}
await openChrome();

let shift = { scale: 1, top: 0 };

async function measureShift(page) {
  await page.evaluate(() => {
    addEventListener("pointerdown", ({ clientX, clientY, pointerType }) => {
      window.touched = { clientX, clientY, pointerType, scale: devicePixelRatio };
    });
  });
  const [x, y] = [wide * 0.5, tall * 0.6];
  touch(60, [[x, y]]);
  await until("the touch arrives", () => page.evaluate(() => window.touched !== undefined), 10);
  const at = await page.evaluate(() => window.touched);
  shift = { scale: at.scale, top: y - at.clientY * at.scale };
  console.log(JSON.stringify({ ...at, ...shift }));
}

async function tapOn(page, thing) {
  await thing.waitFor();
  await page.waitForTimeout(500);
  const box = await thing.boundingBox();
  const { scale, top } = shift;
  touch(80, [[(box.x + box.width / 2) * scale, (box.y + box.height / 2) * scale + top]]);
}

async function tryKeys() {
  const page = await context.newPage();
  await page.setContent(
    `<meta name=viewport content="width=device-width"><textarea style="width:90%;height:80px" autocapitalize=none autocomplete=off spellcheck=false></textarea>`,
  );
  await measureShift(page);
  await tapOn(page, page.locator("textarea"));
  await until("the keyboard shows", keyboardShown, 20);
  await wait(2000);
  picture("keyboard");
  touch(
    200,
    [..."helloy bhn"].map((letter) => places.get(letter)),
  );
  await wait(800);
  console.log(`typed ${JSON.stringify(await page.locator("textarea").inputValue())}`);
  await page.close();
}

const rows = { top: 1716, home: 1870, low: 2025, space: 2180 };
const places = new Map();
const lay = (letters, from, y) =>
  [...letters].forEach((letter, i) => places.set(letter, [wide * (from + 0.05 + i * 0.1), y]));
lay("qwertyuiop", 0, rows.top);
lay("asdfghjkl", 0.05, rows.home);
lay("zxcvbnm", 0.15, rows.low);
places.set(" ", [wide * 0.5, rows.space]);
places.set("\n", [wide * 0.93, rows.space]);
const type = (words, every) =>
  touch(
    every,
    [...words].map((letter) => places.get(letter)),
  );

for (let tries = 0; tries < 3; tries++) {
  try {
    await tryKeys();
    break;
  } catch (error) {
    console.log(`again: ${error.message.split("\n")[0]}`);
    await openChrome();
  }
}

const apps = { main: "http://localhost:8788", branch: "http://localhost:8787" };
const four = "water the pots\ncall mum today\nbuy some garlic\nfind the rake";
const scenes = {
  lines: { place: "Inbox", words: four, speeds: [130, 130, 130, 200, 90, 90, 300] },
  "after tasks": {
    place: "Inbox",
    as: "Task",
    words: "water the pots\n\ncall mum today\nbuy some garlic",
    speeds: [130, 130, 90],
  },
  today: { place: null, words: four, speeds: [130, 130, 90] },
};

let household = 0;
async function run(app, name, scene, every, triesLeft = 3) {
  const { place, as, words } = scene;
  household += 1;
  if (!browser.isConnected()) await openChrome();
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    const query = new URLSearchParams({
      email: "you@example.com",
      household: `trial-${Date.now()}-${household}`,
      return: "/",
    });
    await page.goto(`${apps[app]}/auth/dev?${query}`);
    await page.getByRole("heading", { level: 1, name: "Today", exact: true }).waitFor();
    if (place) {
      await tapOn(page, page.getByRole("button", { name: "Open the menu" }));
      await tapOn(
        page,
        page.getByRole("navigation", { name: "Menu" }).last().getByRole("button", { name: place }),
      );
      await page.getByRole("heading", { level: 1, name: place, exact: true }).waitFor();
    }
    await wait(1000);
    await tapOn(page, page.getByRole("button", { name: "Add something" }));
    await page.getByRole("toolbar", { name: "Tools" }).waitFor();
    if (as) {
      await tapOn(page, page.getByRole("button", { name: /^Type: / }));
      await tapOn(page, page.getByRole("radio", { name: as, exact: true }));
      await wait(800);
    }
    await until("the keyboard shows", keyboardShown, 20);
    await wait(1500);
    const how = type(words, every);
    await wait(1500);
    const said = await page.evaluate(() =>
      [...document.querySelectorAll("textarea, [role=link][aria-label]")]
        .map((each) => each.value ?? each.getAttribute("aria-label"))
        .filter((value) => value !== ""),
    );
    picture(`${name}-${app}-${every}-${household}`.replaceAll(" ", "-"));
    const wanted = words.split("\n").filter(Boolean);
    const right = said.map((line) => line.trim().toLowerCase()).join("|") === wanted.join("|");
    console.log(
      `${right ? "WHOLE" : "LOST "} ${app.padEnd(6)} ${name}, ${every} ms: ${JSON.stringify(said)} (${how})${errors.length ? ` errors: ${errors}` : ""}`,
    );
    return { app, name, every, right };
  } catch (error) {
    picture(`failed-${household}`);
    console.log(`ERROR ${app} ${name}, ${every} ms: ${error.message.split("\n")[0]}`);
    if (triesLeft > 0) return run(app, name, scene, every, triesLeft - 1);
    return { app, name, every, right: null };
  } finally {
    await page.close().catch(() => {});
  }
}

const results = [];
for (const [name, scene] of Object.entries(scenes)) {
  for (const every of scene.speeds) {
    for (const app of ["main", "branch"]) results.push(await run(app, name, scene, every));
  }
}
console.log("\nSUMMARY");
for (const name of Object.keys(scenes)) {
  for (const app of ["main", "branch"]) {
    const all = results.filter((result) => result.name === name && result.app === app);
    const speeds = [...new Set(all.map(({ every }) => every))];
    console.log(
      `${app.padEnd(6)} ${name}: ${speeds
        .map((every) => {
          const those = all.filter((result) => result.every === every);
          return `${every} ms ${those.filter(({ right }) => right).length}/${those.length}`;
        })
        .join(", ")}`,
    );
  }
}
await browser.close();
