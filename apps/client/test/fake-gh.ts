import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** The repository the scripts are run in, as its `origin` remote names it. */
export const repo = "owner/foyer";

/** Runs the Node script `script` in a fresh git checkout on `branch` (`topic` unless given),
 *  holding `files`, with a `gh` that answers each `gh api` path starting with a key of
 *  `answers` with its value. `HEAD` in an answer stands for the checkout's commit. */
export function runWithFakeGh(
  script: string,
  answers: Record<string, unknown>,
  options: { branch?: string; args?: string[]; files?: Record<string, string> } = {},
) {
  const folder = mkdtempSync(path.join(tmpdir(), "fake-gh-"));
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: folder, encoding: "utf8" }).trim();
  git("init", "-q", "-b", options.branch ?? "topic");
  git(
    "-c",
    "user.name=Checks",
    "-c",
    "user.email=checks@example.com",
    "commit",
    "-q",
    "--allow-empty",
    "-m",
    "Start",
  );
  git("remote", "add", "origin", `https://github.com/${repo}.git`);
  const head = git("rev-parse", "HEAD");
  for (const [file, content] of Object.entries(options.files ?? {})) {
    mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    writeFileSync(path.join(folder, file), content);
  }

  const gh = path.join(folder, "gh");
  writeFileSync(
    gh,
    `#!${process.execPath}
const answers = ${JSON.stringify(answers).replaceAll("HEAD", head)};
const asked = process.argv[3];
const key = Object.keys(answers).find((start) => asked.startsWith(start));
if (!key) { console.error("No answer for " + asked); process.exit(1); }
const answer = answers[key];
process.stdout.write(typeof answer === "string" ? answer : JSON.stringify(answer));
`,
  );
  chmodSync(gh, 0o755);
  const run = spawnSync(process.execPath, [script, ...(options.args ?? [])], {
    cwd: folder,
    encoding: "utf8",
    env: { ...process.env, PATH: `${folder}${path.delimiter}${process.env.PATH}` },
  });
  return {
    folder,
    output: run.stdout,
    failed: run.status !== 0 || run.stderr.includes("No answer"),
  };
}
