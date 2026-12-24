import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [file = "", tool = "", ...args] = process.argv.slice(2);

/** What the Mac's tools say and what they did, in a file each run of one reads and writes. */
const mac = JSON.parse(readFileSync(file, "utf8"));

const after = (/** @type {string} */ option) => args[args.indexOf(option) + 1] ?? "";

const built = (/** @type {string} */ app, /** @type {string} */ what) => path.join(app, what);

/** @type {Record<string, () => string | undefined>} */
const tools = {
  curl() {
    if (mac.household === null) process.exit(7);
    return JSON.stringify({ app: "Foyer", storage: "ok", usualApp: mac.household });
  },
  git() {
    if (args[0] === "checkout") mac.head = args.at(-1);
    if (args[0] === "rev-parse") return args[1] === "HEAD" ? mac.head : mac.main;
    return "";
  },
  pnpm() {
    if (args.includes("prebuild")) {
      mkdirSync("ios", { recursive: true });
      mac.prepared = process.env.EXPO_PUBLIC_IPAD_APP;
    }
    return "";
  },
  xcodebuild() {
    if (mac.broken.includes(mac.head)) process.exit(65);
    const app = path.join(after("-derivedDataPath"), "Build/Products/Release-iphoneos/Foyer.app");
    mkdirSync(app, { recursive: true });
    const opens = process.env.EXPO_PUBLIC_IPAD_APP === "new" ? "new" : "todays";
    if ((mac.prepared === "new") !== (opens === "new")) process.exit(65);
    const build = { opens, commit: mac.head, backend: process.env.EXPO_PUBLIC_BACKEND_URL };
    writeFileSync(built(app, "main.json"), JSON.stringify(build));
    writeFileSync(built(app, "embedded.mobileprovision"), "");
    return "";
  },
  security() {
    copyFileSync(after("-i"), after("-o"));
    return "";
  },
  plutil() {
    const soon = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    if (args[1] === "ProvisionedDevices") return JSON.stringify(["0001"]);
    return args[1] === "ExpirationDate" ? soon.toISOString() : "ABCDE12345.foyer";
  },
  osascript() {
    mac.notified.push(args.at(-1));
    return "";
  },
  xcrun() {
    if (args.includes("list")) {
      const iPad = {
        identifier: "id-0001",
        deviceProperties: { name: "Kitchen" },
        hardwareProperties: { udid: "0001", reality: "physical", deviceType: "iPad" },
        connectionProperties: { tunnelState: mac.isAway ? "unavailable" : "disconnected" },
      };
      writeFileSync(after("--json-output"), JSON.stringify({ result: { devices: [iPad] } }));
      return "";
    }
    const app = args.find((arg) => arg.endsWith(".app")) ?? "";
    mac.onIPad = JSON.parse(readFileSync(built(app, "main.json"), "utf8"));
    return "";
  },
};

const says = tools[tool]?.();
writeFileSync(file, JSON.stringify(mac));
if (says) console.log(says);
