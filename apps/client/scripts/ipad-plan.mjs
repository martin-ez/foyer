// What `scripts/ipad.mjs` decides, apart from what it runs: when the iPad's signature is due for
// renewal, which iPad to install on, why a build failed, and the launchd job that renews it.

const hour = 60 * 60 * 1000;
const day = 24 * hour;

/** How often the scheduled job looks at the iPad's signature, in seconds. */
export const checkEvery = 6 * 60 * 60;

/** How long before the signature ends the job renews it, so that a few missed runs don't matter. */
export const renewBefore = 3 * day;

/** How long before the signature ends a failed renewal tells the owner, with a notification. */
export const warnBefore = day;

/** The exit codes of `ipad install`, so the scheduled job can tell what went wrong. */
export const exitCodes = { failed: 1, away: 3, signing: 4, build: 5 };

/**
 * Whether the signature of what was installed on the iPad, `{ expires }` with an ISO date, needs
 * renewing at `now`, in milliseconds. Nothing installed by these scripts yet is due at once.
 * @param {{ expires: string } | undefined} installed
 * @param {number} now
 */
export function isDue(installed, now) {
  if (!installed) return true;
  return Date.parse(installed.expires) - now < renewBefore;
}

/**
 * Whether a failed renewal should tell the owner: when the signature ends within `warnBefore`,
 * or has ended, or when only they can fix it, such as by signing in to Xcode again.
 * @param {{ expires: string } | undefined} installed
 * @param {number} now
 * @param {boolean} needsOwner
 */
export function shouldWarn(installed, now, needsOwner) {
  if (needsOwner) return true;
  return installed !== undefined && Date.parse(installed.expires) - now < warnBefore;
}

/**
 * @typedef {{ id: string, udid: string, name: string, reachable: boolean }} IPad
 * @typedef {{
 *   identifier: string,
 *   deviceProperties?: { name?: string },
 *   hardwareProperties?: { udid?: string, reality?: string, deviceType?: string },
 *   connectionProperties?: { tunnelState?: string },
 * }} ListedDevice
 */

/**
 * Picks the iPad to install on from the devices `xcrun devicectl list devices` lists: the one
 * `wanted` names, by its name or identifier, or else the only real iPad paired with this Mac.
 * @param {ListedDevice[]} devices
 * @param {string | undefined} wanted
 * @returns {{ ipad: IPad } | { problem: string }}
 */
export function pickIPad(devices, wanted) {
  const ipads = devices
    .filter(
      (device) =>
        device.hardwareProperties?.reality === "physical" &&
        device.hardwareProperties.deviceType === "iPad",
    )
    .map((device) => ({
      id: device.identifier,
      udid: device.hardwareProperties?.udid ?? device.identifier,
      name: device.deviceProperties?.name ?? device.identifier,
      reachable: device.connectionProperties?.tunnelState !== "unavailable",
    }));
  if (wanted) {
    const ipad = ipads.find((each) => [each.name, each.id, each.udid].includes(wanted));
    if (ipad) return { ipad };
    return { problem: `No iPad paired with this Mac is called ${wanted}.${choices(ipads)}` };
  }
  const [only, ...others] = ipads;
  if (!only) return { problem: "No iPad is paired with this Mac." };
  if (others.length > 0) {
    return {
      problem: `Several iPads are paired with this Mac: name one in IPAD.${choices(ipads)}`,
    };
  }
  return { ipad: only };
}

/** @param {IPad[]} ipads */
function choices(ipads) {
  if (ipads.length === 0) return "";
  return ` The paired iPads: ${ipads.map((ipad) => `${ipad.name} (${ipad.udid})`).join(", ")}.`;
}

const signingFailures = [
  /Communication with Apple failed/i,
  /No Accounts?\b/i,
  /No account for team/i,
  /requires a development team/i,
  /No profiles for .* were found/i,
  /Failed Registering Bundle Identifier/i,
  /maximum number of registered/i,
  /session has expired/i,
  /Unable to log in/i,
  /Provisioning profile .* doesn't include/i,
];

/**
 * The line of `xcodebuild`'s output that says it couldn't sign the app, if that's why it failed.
 * @param {string} output
 */
export function signingProblem(output) {
  return output
    .split("\n")
    .find((line) => /error/i.test(line) && signingFailures.some((failure) => failure.test(line)))
    ?.trim();
}

/**
 * What the owner can do about a line `signingProblem` found: sign in to Xcode again when it lost
 * the Apple account, and otherwise plug the iPad in, which lets Xcode register it with the team.
 * @param {string} problem
 */
export function signingAdvice(problem) {
  if (/account|session|log in|credentials/i.test(problem)) {
    return "Open Xcode, sign in to the Apple account under Settings, then Accounts, and try again.";
  }
  return "Plug the iPad into this Mac, unlock it, and try again.";
}

/**
 * The `PATH` the scheduled job runs with: the one it was scheduled from, without the folders of
 * the checkout's own packages, which pnpm adds to the path of every script it runs.
 * @param {string} path
 */
export function jobPath(path) {
  const folders = path.split(":").filter((folder) => folder && !folder.includes("/node_modules/"));
  return [...new Set(folders)].join(":");
}

/**
 * The launchd job, as a property list, that runs `command` every `checkEvery` seconds with `env`,
 * writing what it says to `log`.
 * @param {{ label: string, command: string[], env: Record<string, string>, log: string }} job
 */
export function launchAgent({ label, command, env, log }) {
  const string = (/** @type {string} */ value) => `<string>${escapeXml(value)}</string>`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    "<dict>",
    `  <key>Label</key>${string(label)}`,
    "  <key>ProgramArguments</key>",
    "  <array>",
    ...command.map((argument) => `    ${string(argument)}`),
    "  </array>",
    "  <key>EnvironmentVariables</key>",
    "  <dict>",
    ...Object.entries(env).map(
      ([name, value]) => `    <key>${escapeXml(name)}</key>${string(value)}`,
    ),
    "  </dict>",
    `  <key>StartInterval</key><integer>${checkEvery}</integer>`,
    `  <key>StandardOutPath</key>${string(log)}`,
    `  <key>StandardErrorPath</key>${string(log)}`,
    "</dict>",
    "</plist>",
    "",
  ].join("\n");
}

/** @param {string} text */
function escapeXml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
