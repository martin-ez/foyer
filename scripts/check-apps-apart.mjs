// `pnpm check-apps-apart [folder]`, which `pnpm check` and CI run, fails when today's app uses the
// new app's code or the new app uses today's, so that the two never grow into one. The new app is
// what's in folders named `documents`, and everything else is today's, but for the parts below.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const rulesOfBoth = [
  "packages/shared/src/budget",
  "packages/shared/src/dates",
  "packages/shared/src/debt",
  "packages/shared/src/id",
  "packages/shared/src/jpeg",
  "packages/shared/src/order",
  "packages/shared/src/repeat",
  "packages/shared/src/space-colour",
  "packages/shared/src/space-name",
  "packages/shared/src/time",
];

const signingIn = [
  "apps/client/src/session/kept-as",
  "apps/client/src/session/session",
  "apps/client/src/session/session-token",
  "apps/client/src/session/sign-in",
  "apps/server/src/allowlist",
  "apps/server/src/capture-keys",
  "apps/server/src/sessions",
  "apps/server/src/signed-in",
  "packages/shared/proto/foyer/capture",
  "packages/shared/proto/foyer/member",
  "packages/shared/proto/foyer/session",
];

const makingIds = ["apps/client/src/random-values"];

const readingLanguages = ["apps/server/src/currency"];

const readingCloudflaresUsage = ["apps/server/src/usage", "apps/server/test/cloudflare-analytics"];

const askingGoogle = [
  "apps/server/src/fake-google",
  "apps/server/src/fake-series",
  "apps/server/src/google",
  "apps/server/src/google-calendar",
  "apps/server/src/html-text",
  "apps/server/src/local",
  "apps/server/src/secrets",
];

const runningLocally = ["apps/server/src/offline"];

const copyingAndRestoring = [
  "apps/server/src/backups",
  "apps/server/src/load-copy",
  "apps/server/src/rollback",
];

const runningTheChecks = [
  "apps/client/motion-checks/frames",
  "apps/client/motion-checks/measure",
  "apps/client/open-checks/measure",
  "apps/client/web-checks/addresses",
  "apps/client/web-checks/browser",
  "apps/client/web-checks/screenshot",
  "apps/client/web-checks/sign-in",
];

const shared = [
  ...rulesOfBoth,
  ...signingIn,
  ...makingIds,
  ...readingLanguages,
  ...readingCloudflaresUsage,
  ...askingGoogle,
  ...runningLocally,
  ...copyingAndRestoring,
  ...runningTheChecks,
];

const usesBoth = [
  "apps/client/index",
  "apps/client/public/index.html",
  "apps/client/src/switch",
  "apps/client/test/switch",
  "apps/client/web-checks/switch",
  "apps/server/src/index",
  "apps/server/src/conversion",
  "apps/server/src/restore",
  "apps/server/src/switch",
  "apps/server/test/conversion",
  "apps/server/test/switch",
  "packages/shared/test/check-apps-apart.test",
];

const names = { today: "today's app", new: "the new app", shared: "a shared part" };

const repository = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, ".."));
const sharedPackage = "@foyer/shared";

function sourceFiles() {
  const listed = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--deduplicate"],
    { cwd: repository, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return listed
    .split("\0")
    .filter((file) => /^(apps|packages)\/.*\.([cm]?[jt]sx?|proto)$/.test(file));
}

function read(file) {
  try {
    return readFileSync(path.join(repository, file), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return "";
    throw error;
  }
}

function partOf(file) {
  const contractOfGenerated = file.replace(
    /^packages\/shared\/src\/gen\//,
    "packages/shared/proto/",
  );
  return withoutExtension(contractOfGenerated);
}

function withoutExtension(file) {
  return file.replace(/(\.web|\.d)?\.([cm]?[jt]sx?|proto)$/, "");
}

function isIn(parts, part) {
  return parts.some((each) => part === each || part.startsWith(`${each}/`));
}

function sideOf(part) {
  if (part.split("/").includes("documents")) return "new";
  if (isIn(usesBoth, part)) return "both";
  return isIn(shared, part) ? "shared" : "today";
}

function partNamedBy(text, file) {
  if (/^\.{1,2}(\/|$)/.test(text)) return partOf(path.posix.join(path.posix.dirname(file), text));
  if (text === sharedPackage) return "packages/shared/src/index";
  if (text.startsWith(`${sharedPackage}/`)) {
    return partOf(`packages/shared/src/${text.slice(sharedPackage.length + 1)}`);
  }
  return file.endsWith(".proto") && text.startsWith("foyer/")
    ? partOf(`packages/shared/proto/${text}`)
    : null;
}

function mayUse(user, used) {
  if (user === "both" || used === "both" || user === used) return true;
  return user === "shared" ? used === "today" : used === "shared";
}

const found = [];
for (const file of sourceFiles()) {
  const user = sideOf(partOf(file));
  read(file)
    .split("\n")
    .forEach((line, index) => {
      if (/^\s*(\/\/|\/\*|\*)/.test(line)) return;
      for (const [, text] of line.matchAll(/["'`]([^"'`]+)["'`]/g)) {
        const part = partNamedBy(text, file);
        const used = part && sideOf(part);
        if (used && !mayUse(user, used)) {
          found.push(`${file}:${index + 1} is ${names[user]}, and uses ${names[used]}: ${text}`);
        }
      }
    });
}

if (found.length > 0) {
  console.error(found.join("\n"));
  console.error(
    `\n${found.length} use(s) of the other app's code. Today's app and the new one share only the parts listed in scripts/check-apps-apart.mjs, and the new app imports them from the shared package through ${sharedPackage}/documents.`,
  );
  process.exit(1);
}
