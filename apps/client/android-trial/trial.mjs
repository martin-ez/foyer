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
const twelve = [four, four, four].join("\n");
const parts = {
  inbox: [
    ["branch", "Inbox", four, 130],
    ["main", "Inbox", four, 130],
    ["branch", "Inbox", twelve, 130],
    ["control", "", twelve, 130],
    ["main", "Inbox", twelve, 130],
    ["branch", "Inbox", twelve, 130],
    ["control", "", twelve, 130],
    ["branch", "Inbox", twelve, 130],
    ["control", "", twelve, 130],
    ["branch", "Inbox", four, 130],
    ["main", "Inbox", four, 130],
  ],
  others: [
    ["branch", "Today", twelve, 130],
    ["main", "Today", four, 130],
    ["branch", "Inbox", twelve, 90],
    ["main", "Inbox", four, 90],
    ["control", "", twelve, 90],
    ["branch", "Inbox", twelve, 200],
    ["main", "Inbox", four, 200],
    ["branch", "Inbox", "water the pots\n\ncall mum today\nbuy some garlic", 130],
    ["main", "Inbox", "water the pots\n\ncall mum today\nbuy some garlic", 130],
    ["branch", "Today", four, 130],
    ["main first tap", "Inbox", "", 0],
    ["branch first tap", "Inbox", "", 0],
  ],
};

function watch() {
  window.seen = [];
  const names =
    "pointerdown pointerup pointercancel click focusin focusout beforeinput input compositionstart compositionend selectionchange visibilitychange";
  for (const name of names.split(" ")) {
    const note = (event) => {
      const field = document.activeElement;
      const typed = field instanceof HTMLTextAreaElement;
      window.seen.push(
        [
          Math.round(performance.now()),
          name,
          event.inputType ?? "",
          event.data ?? "",
          typed ? JSON.stringify(field.value) : (field?.tagName ?? ""),
          typed ? field.selectionStart : "",
        ].join(" "),
      );
    };
    document.addEventListener(name, note, true);
  }
}

const control = `<meta name=viewport content="width=device-width"><p id=said></p>
<textarea style="width:90%;height:60px;font-size:16px" autocapitalize=sentences spellcheck=true enterkeyhint=enter></textarea>
<script>
const field = document.querySelector("textarea");
window.lines = [];
field.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  window.lines.push(field.value);
  field.value = "";
  field.setSelectionRange(0, 0);
});
</script>`;

let household = 0;
async function openPlace(page, app, place, byMenu) {
  const query = new URLSearchParams({
    email: "you@example.com",
    household: `trial-${Date.now()}-${household}`,
    return: "/",
  });
  await page.goto(`${apps[app]}/auth/dev?${query}`);
  const menu = page.getByRole("button", { name: "Open the menu" });
  await menu.waitFor();
  await wait(1500);
  const heading = page.getByRole("heading", { level: 1, name: place, exact: true });
  if (byMenu || !(await heading.isVisible())) {
    await tapOn(page, menu);
    const entry = page.getByRole("navigation", { name: "Menu" }).last();
    await tapOn(page, entry.getByRole("button", { name: place }));
    await heading.waitFor();
  }
  await wait(1000);
}

async function run(which, place, words, every) {
  household += 1;
  const [app] = which.split(" ");
  const name = `${household}-${which}-${place}-${every}`.replaceAll(" ", "-");
  if (!browser.isConnected()) await openChrome();
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  let step = "opens";
  try {
    if (which === "control") {
      await page.setContent(control);
      await page.evaluate(watch);
      await tapOn(page, page.locator("textarea"));
    } else {
      await openPlace(page, app, place, words !== "");
      await page.evaluate(watch);
      step = "taps +";
      await tapOn(page, page.getByRole("button", { name: "Add something" }));
      await page.getByRole("toolbar", { name: "Tools" }).waitFor();
    }
    step = "the keyboard shows";
    if (!(await until(step, keyboardShown, 16))) throw new Error("no keyboard");
    if (words === "") return console.log(`FINE  ${which}`);
    await wait(1500);
    step = "types";
    const how = type(words, every);
    await wait(1500);
    const said = await page.evaluate(() =>
      window.lines
        ? [...window.lines, document.querySelector("textarea").value]
        : [...document.querySelectorAll("textarea, [role=link][aria-label]")]
            .map((each) => each.value ?? each.getAttribute("aria-label"))
            .filter((value) => value !== ""),
    );
    picture(name);
    const wanted = words.split("\n").filter(Boolean);
    const lines = said.map((line) => line.trim());
    const whole = wanted.filter((line, i) => lines[i]?.toLowerCase() === line).length;
    const right = whole === wanted.length && lines.length === wanted.length;
    const capitals = lines.filter((line) => /[A-Z]/.test(line.slice(1)));
    console.log(
      `${right ? "WHOLE" : "LOST "} ${which.padEnd(7)} ${place.padEnd(5)} ${every} ms: ${whole}/${wanted.length} whole, odd capitals ${JSON.stringify(capitals)}, ${JSON.stringify(said)} (${how})`,
    );
  } catch (error) {
    picture(`failed-${name}`);
    const state = await page
      .evaluate(() => [document.visibilityState, document.hasFocus(), location.pathname])
      .catch(() => []);
    console.log(`ERROR ${name} when it ${step}: ${error.message.split("\n")[0]} ${state}`);
  } finally {
    const seen = await page.evaluate(() => window.seen ?? []).catch(() => []);
    writeFileSync(`${out}/${name}.txt`, seen.join("\n"));
    if (words === "") console.log(seen.slice(0, 40).join("\n"));
    await page.close().catch(() => {});
  }
}

for (const [which, place, words, every] of parts[process.env.TRIAL_PART]) {
  await run(which, place, words, every);
}
await browser.close();
