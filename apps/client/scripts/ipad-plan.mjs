// What `scripts/ipad.mjs` decides, apart from what it runs: which commit goes on the iPad, when its
// signature is due for renewal, which iPad to install on, which backend a trial calls, why a build
// failed, and the launchd job that renews it.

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
 * What these scripts installed on the iPad last, with the last commit they installed for the
 * household, outside a trial, and the preview that a trial calls.
 * @typedef {{
 *   commit: string,
 *   changed: boolean,
 *   installedAt: string,
 *   expires: string,
 *   lastCommit?: string,
 *   trial?: string,
 * }} Installed
 */

/**
 * Reads the file where these scripts write what they installed, or wrote it while there were two
 * apps to install.
 * @param {string} file
 * @returns {Installed}
 */
export function readInstalledFile(file) {
  const { app: _, lastCommits, lastCommit = lastCommits?.new, ...installed } = JSON.parse(file);
  return lastCommit ? { ...installed, lastCommit } : installed;
}

/**
 * What's installed after `build` went on the iPad over `before`. Neither a trial nor a build of
 * uncommitted changes, which can't be made again, counts as the last commit.
 * @param {Omit<Installed, "lastCommit">} build
 * @param {Installed | undefined} before
 * @returns {Installed}
 */
export function installedOver(build, before) {
  const lastCommit = build.changed || build.trial ? before?.lastCommit : build.commit;
  return lastCommit ? { ...build, lastCommit } : build;
}

/**
 * The commit to install the household's Foyer from when `main` doesn't build: the last one that
 * worked, or a trial's own when there's no other.
 * @param {string} main
 * @param {Installed | undefined} installed
 */
export function commitInsteadOf(main, installed) {
  const last = installed?.lastCommit ?? (installed?.trial && installed.commit);
  return last === main ? undefined : last;
}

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

/**
 * The preview a trial calls: the one `named`, or else the one beside the household's address on
 * `workers.dev`. Never the household itself, which would take what's tried for real.
 * @param {string} household
 * @param {string | undefined} named
 * @returns {{ preview: string } | { problem: string }}
 */
export function previewFor(household, named) {
  const { host, origin } = new URL(household);
  if (!named && !/^foyer\.[^.]+\.workers\.dev$/.test(host)) {
    return { problem: "Name the preview's address: `ipad trial https://…`." };
  }
  const address = named ?? `https://preview-${host}`;
  if (!URL.canParse(address) || new URL(address).protocol !== "https:") {
    return { problem: `${address} isn't an address that starts with https://.` };
  }
  const preview = new URL(address).origin;
  if (preview === origin) {
    return { problem: `${preview} is the household's own address, and a trial never calls it.` };
  }
  return { preview };
}

/**
 * The settings Foyer is built with: the app's id, and calling the household, or in a trial, calling
 * that preview and keeping what it keeps apart.
 * @param {string} appId
 * @param {string} household
 * @param {string} [trial]
 */
export function buildSettings(appId, household, trial) {
  return {
    BUILD_APP_ID: appId,
    EXPO_PUBLIC_BACKEND_URL: trial ?? household,
    EXPO_PUBLIC_IPAD_TRIAL: trial ? "1" : "",
  };
}

/**
 * Whether the app's bundle calls the backend it was built for: the preview alone in a trial, and
 * otherwise the household.
 * @param {Buffer} bundle
 * @param {string} household
 * @param {string | undefined} trial
 */
export function callsItsBackend(bundle, household, trial) {
  if (!trial) return bundle.includes(household);
  return bundle.includes(trial) && !bundle.includes(new URL(household).origin);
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
