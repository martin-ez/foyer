// `pnpm --filter @foyer/client web-checks-results [branch]` prints how the web checks did in CI on
// a branch, the current one unless given another: each part's result and time, and for a failed
// part, its failed checks with their errors and how to download their traces, through `gh api`.
import { execFileSync } from "node:child_process";

const repo = repositoryOf(git("remote", "get-url", "origin"));
const branch = process.argv[2] ?? git("rev-parse", "--abbrev-ref", "HEAD");
const headOfBranch = process.argv[2] ? null : git("rev-parse", "HEAD");
const maxLinesPerPart = 150;

const runs = api(`repos/${repo}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=50`);
const run = runs.workflow_runs.find(({ path }) => path === ".github/workflows/web-checks.yml");
if (!run) {
  console.log(
    `The web checks haven't run in CI on ${branch} yet. Push it, or open its pull request.`,
  );
  process.exit(0);
}

console.log(
  `Web checks on ${branch}, at ${run.head_sha.slice(0, 7)}: ${run.conclusion ?? run.status}`,
);
console.log(run.html_url);
if (headOfBranch && headOfBranch !== run.head_sha) {
  console.log(
    `That isn't this checkout's commit, ${headOfBranch.slice(0, 7)}: push it, or wait for its run.`,
  );
}

const { jobs } = api(`repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`);
for (const job of jobs) {
  console.log(`  ${job.name}: ${job.conclusion ?? job.status}${timeTaken(job)}`);
}

for (const job of jobs.filter(({ conclusion }) => conclusion === "failure")) {
  console.log(`\n${job.name}\n`);
  console.log(playwrightSummaryOfFailures(text(`repos/${repo}/actions/jobs/${job.id}/logs`)));
}

if (jobs.some(({ conclusion }) => conclusion === "failure")) {
  const { artifacts } = api(`repos/${repo}/actions/runs/${run.id}/artifacts`);
  for (const artifact of artifacts) {
    console.log(
      `\nTraces in ${artifact.name}: gh api repos/${repo}/actions/artifacts/${artifact.id}/zip > ${artifact.name}.zip`,
    );
  }
}

function playwrightSummaryOfFailures(log) {
  const lines = log.split("\n").map((line) => line.replace(/^\S+Z /, ""));
  const first = lines.findIndex((line) => /^\s+1\) \[(ipad|phone)\]/.test(line));
  if (first === -1) return lines.slice(-40).join("\n");
  const counts = lines.findIndex((line, index) => index > first && /^\s+\d+ passed/.test(line));
  const summary = lines.slice(first, counts === -1 ? undefined : counts + 1);
  if (summary.length <= maxLinesPerPart) return summary.join("\n");
  const left = summary.length - maxLinesPerPart;
  return [...summary.slice(0, maxLinesPerPart), `… and ${left} more lines in the job's log.`].join(
    "\n",
  );
}

function timeTaken({ started_at, completed_at }) {
  if (!started_at || !completed_at) return "";
  const minutes = (Date.parse(completed_at) - Date.parse(started_at)) / 60_000;
  return `, in ${minutes.toFixed(1)} minutes`;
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
