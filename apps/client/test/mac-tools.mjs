import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const [file = "", tool = "", ...args] = process.argv.slice(2);

const mac = JSON.parse(readFileSync(file, "utf8"));

const after = (/** @type {string} */ option) => args[args.indexOf(option) + 1] ?? "";

const built = (/** @type {string} */ app, /** @type {string} */ what) => path.join(app, what);

/** @type {Record<string, () => string | undefined>} */
const tools = {
  git() {
    if (args[0] === "checkout") mac.head = args.at(-1);
    if (args[0] === "rev-parse") return args[1] === "HEAD" ? mac.head : mac.main;
    return "";
  },
  pnpm() {
    if (!args.includes("prebuild")) return "";
    const { getConfig } = createRequire(import.meta.url)("expo/config");
    const { exp } = getConfig(path.join(import.meta.dirname, ".."));
    mkdirSync("ios", { recursive: true });
    writeFileSync("ios/app-id", exp.ios.bundleIdentifier);
    return "";
  },
  xcodebuild() {
    if (mac.broken.includes(mac.head)) process.exit(65);
    const app = path.join(after("-derivedDataPath"), "Build/Products/Release-iphoneos/Foyer.app");
    mkdirSync(app, { recursive: true });
    const id = readFileSync("app-id", "utf8");
    const build = { commit: mac.head, backend: process.env.EXPO_PUBLIC_BACKEND_URL, id };
    writeFileSync(built(app, "main.jsbundle"), JSON.stringify(build));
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
    if (args[1] === "ExpirationDate") return soon.toISOString();
    return readFileSync(args.at(-1) ?? "", "utf8");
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
    mac.onIPad = JSON.parse(readFileSync(built(app, "main.jsbundle"), "utf8"));
    return "";
  },
};

const says = tools[tool]?.();
writeFileSync(file, JSON.stringify(mac));
if (says) console.log(says);
