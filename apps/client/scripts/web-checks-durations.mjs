// `pnpm --filter @foyer/client web-checks-durations [branch]` writes `web-checks/durations.json`
// from the last finished web checks run in CI on a branch, `main` unless given another: how many
// seconds each check file took, in every viewport, by which CI splits the checks into parts.
import { execFileSync } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const repo = repositoryOf(git("remote", "get-url", "origin"));
const branch = process.argv[2] ?? "main";
const folder = path.join(git("rev-parse", "--show-toplevel"), "apps", "client", "web-checks");

const runs = api(
  `repos/${repo}/actions/runs?branch=${encodeURIComponent(branch)}&status=completed&per_page=50`,
);
const run = runs.workflow_runs.find(
  ({ path, conclusion }) =>
    path === ".github/workflows/web-checks.yml" && ["success", "failure"].includes(conclusion),
);
if (!run) {
  console.log(`The web checks haven't finished a run in CI on ${branch} to take their times from.`);
  process.exit(1);
}

const seconds = {};
const { jobs } = api(`repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`);
for (const job of jobs) {
  for (const { file, took } of checkTimes(text(`repos/${repo}/actions/jobs/${job.id}/logs`))) {
    seconds[file] = (seconds[file] ?? 0) + took;
  }
}

const files = Object.keys(seconds).sort();
const table = Object.fromEntries(files.map((file) => [file, Math.round(seconds[file])]));
writeFileSync(path.join(folder, "durations.json"), `${JSON.stringify(table, null, 2)}\n`);
const minutes = Object.values(seconds).reduce((sum, each) => sum + each, 0) / 60;
console.log(
  `Wrote how long ${files.length} check files took, ${minutes.toFixed(1)} minutes in all, in the run at ${run.head_sha.slice(0, 7)}:`,
);
console.log(run.html_url);
const missing = readdirSync(folder).filter(
  (name) => name.endsWith(".check.ts") && !(name in seconds),
);
if (missing.length > 0) {
  console.log(`No time for ${missing.join(", ")}, which count as an average check file.`);
}

function checkTimes(log) {
  const line =
    /^\S+Z\s+[✓✘]\s+\d+ \[\w+\] › web-checks\/([\w.-]+\.check\.ts):\d+:\d+ › .* \(([\d.]+)(ms|s|m)\)$/;
  const inSeconds = { ms: 0.001, s: 1, m: 60 };
  return log.split("\n").flatMap((each) => {
    const match = each.match(line);
    return match ? [{ file: match[1], took: Number(match[2]) * inSeconds[match[3]] }] : [];
  });
}

function repositoryOf(remote) {
  const match = remote.match(/([^/:]+)\/([^/]+?)(\.git)?$/);
  if (!match) throw new Error(`Can't tell the repository from the remote ${remote}.`);
  return `${match[1]}/${match[2]}`;
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function api(path) {
  return JSON.parse(text(path));
}

function text(path) {
  return execFileSync("gh", ["api", path], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}
