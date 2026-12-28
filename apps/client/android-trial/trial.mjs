// Types on an Android emulator with its keyboard's own keys, in the web app of main and of this branch.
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

const [wide, tall] = shell("wm size").match(/(\d+)x(\d+)/).slice(1).map(Number);
console.log(`screen ${wide}x${tall}, Android ${shell("getprop ro.build.version.release").trim()}`);
console.log(shell("dumpsys package com.android.chrome | grep versionName | head -1").trim());
console.log(shell("dumpsys package com.google.android.inputmethod.latin | grep versionName | head -1").trim());
console.log(shell("settings get secure default_input_method").trim());

const browser = await chromium.connectOverCDP("http://localhost:9222");
const [context] = browser.contexts();

// Finds the rows of keys: up the screen at x = 0.56, where they are space, b, h and y.
async function findRows() {
  const page = await context.newPage();
  await page.goto("http://localhost:8787/auth/dev/none").catch(() => {});
  await page.setContent(`<meta name=viewport content="width=device-width"><textarea style="width:90%;height:80px" autocapitalize=none autocomplete=off spellcheck=false></textarea>`);
  await page.locator("textarea").tap();
  if (!(await until("the keyboard shows", keyboardShown, 20))) picture("no-keyboard");
  await wait(3000);
  picture("keyboard");
  const rows = {};
  const value = () => page.locator("textarea").inputValue();
  let before = await value();
  for (let y = tall - 20; y > tall * 0.5; y -= 16) {
    touch(60, [[wide * 0.56, y]]);
    await wait(60);
    const now = await value();
    const letter = now.length > before.length ? now.at(-1).toLowerCase() : null;
    before = now;
    if (letter && " bhy".includes(letter)) (rows[letter] ??= []).push(y);
    else if (rows.y) break;
  }
  console.log(JSON.stringify(rows));
  picture("keyboard-after");
  await page.close();
  const middle = (all) => (all[0] + all.at(-1)) / 2;
  return { top: middle(rows.y), home: middle(rows.h), low: middle(rows.b), space: middle(rows[" "]) };
}

const rows = await findRows();
const places = new Map();
const lay = (letters, from, y) =>
  [...letters].forEach((letter, i) => places.set(letter, [wide * (from + 0.05 + i * 0.1), y]));
lay("qwertyuiop", 0, rows.top);
lay("asdfghjkl", 0.05, rows.home);
lay("zxcvbnm", 0.15, rows.low);
places.set(" ", [wide * 0.5, rows.space]);
places.set("\n", [wide * 0.93, rows.space]);
const type = (words, every) => touch(every, [...words].map((letter) => places.get(letter)));

const apps = { main: "http://localhost:8788", branch: "http://localhost:8787" };
const four = "water the pots\ncall mum today\nbuy some garlic\nfind the rake";
const scenes = {
  // The lines of the issue, in the Inbox.
  lines: { place: "Inbox", words: four, speeds: [130, 130, 130, 200, 90, 90, 300] },
  // Tasks, where a second Return ends the list and turns the row into another.
  "after tasks": { place: "Inbox", as: "Task", words: "water the pots\n\ncall mum today\nbuy some garlic", speeds: [130, 130, 90] },
  // Tasks for today, which get their rows another way.
  today: { place: null, words: four, speeds: [130, 130, 90] },
};

let household = 0;
async function run(app, name, { place, as, words }, every) {
  household += 1;
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    const query = new URLSearchParams({ email: "you@example.com", household: `trial-${Date.now()}-${household}`, return: "/" });
    await page.goto(`${apps[app]}/auth/dev?${query}`);
    await page.getByRole("heading", { level: 1, name: "Today", exact: true }).waitFor();
    if (place) {
      await page.getByRole("button", { name: "Open the menu" }).tap();
      await page.getByRole("navigation", { name: "Menu" }).last().getByRole("button", { name: place }).tap();
      await page.getByRole("heading", { level: 1, name: place, exact: true }).waitFor();
    }
    await wait(1000);
    await page.getByRole("button", { name: "Add something" }).tap();
    await page.getByRole("toolbar", { name: "Tools" }).waitFor();
    if (as) {
      await page.getByRole("button", { name: /^Type: / }).tap();
      await page.getByRole("radio", { name: as, exact: true }).tap();
      await wait(800);
    }
    await until("the keyboard shows", keyboardShown, 20);
    await wait(1500);
    const how = type(words, every);
    await wait(1500);
    const said = await page.evaluate(() =>
      [...document.querySelectorAll("textarea")].map(({ value }) => value).filter((value) => value !== ""),
    );
    picture(`${name}-${app}-${every}-${household}`.replaceAll(" ", "-"));
    const wanted = words.split("\n").filter(Boolean);
    const right = said.map((line) => line.trim().toLowerCase()).join("|") === wanted.join("|");
    console.log(`${right ? "WHOLE" : "LOST "} ${app.padEnd(6)} ${name}, ${every} ms: ${JSON.stringify(said)} (${how})${errors.length ? ` errors: ${errors}` : ""}`);
    return { app, name, every, right };
  } catch (error) {
    picture(`failed-${household}`);
    console.log(`ERROR ${app} ${name}, ${every} ms: ${error.message.split("\n")[0]}`);
    return { app, name, every, right: null };
  } finally {
    await page.close();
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
      `${app.padEnd(6)} ${name}: ${speeds.map((every) => {
        const those = all.filter((result) => result.every === every);
        return `${every} ms ${those.filter(({ right }) => right).length}/${those.length}`;
      }).join(", ")}`,
    );
  }
}
await browser.close();
