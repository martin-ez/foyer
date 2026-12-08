import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { repo, runWithFakeGh } from "./fake-gh";

const script = path.join(import.meta.dirname, "..", "scripts", "web-checks-durations.mjs");
const workflow = ".github/workflows/web-checks.yml";
const checks = "apps/client/web-checks";
const table = `${checks}/durations.json`;

const checkFiles = {
  [`${checks}/smoke.check.ts`]: "",
  [`${checks}/text.check.ts`]: "",
  [`${checks}/notebook.check.ts`]: "",
  [`${checks}/tasks.ts`]: "",
};

const firstPartLog = [
  "2026-12-06T13:19:26.1Z Running 4 tests using 2 workers",
  "2026-12-06T13:19:27.1Z   ✓  1 [ipad] › web-checks/smoke.check.ts:12:5 › opens (3.1s)",
  "2026-12-06T13:19:28.1Z   ✓  2 [phone] › web-checks/smoke.check.ts:12:5 › opens (900ms)",
  "2026-12-06T13:21:00.1Z   ✘  3 [ipad] › web-checks/text.check.ts:81:5 › types (in bold) (1.5m)",
  "2026-12-06T13:21:01.1Z   -  4 [phone] › web-checks/text.check.ts:90:5 › only on an iPad",
  "2026-12-06T13:25:00.4Z   3 passed (5.2m)",
].join("\n");

const secondPartLog =
  "2026-12-06T13:19:27.1Z   ✓  1 [phone] › web-checks/text.check.ts:81:5 › types (in bold) (40s)";

function aRun(fields: Record<string, unknown>) {
  return {
    id: 5,
    path: workflow,
    head_sha: "0123456789abcdef",
    status: "completed",
    conclusion: "failure",
    html_url: "https://github.com/owner/foyer/actions/runs/5",
    ...fields,
  };
}

function durations(answers: Record<string, unknown>, args: string[] = []) {
  const run = runWithFakeGh(script, answers, { files: checkFiles, args });
  const read = () => JSON.parse(readFileSync(path.join(run.folder, table), "utf8"));
  return { ...run, table: read };
}

describe("web-checks-durations", () => {
  it("writes how many seconds each check file took in every viewport and part of main's last finished run", () => {
    const { output, failed, table } = durations({
      [`repos/${repo}/actions/runs?branch=main&status=completed`]: {
        workflow_runs: [
          aRun({ id: 4, path: ".github/workflows/ci.yml", conclusion: "success" }),
          aRun({ id: 3, conclusion: "cancelled" }),
          aRun({}),
        ],
      },
      [`repos/${repo}/actions/runs/5/jobs`]: { jobs: [{ id: 11 }, { id: 12 }] },
      [`repos/${repo}/actions/jobs/11/logs`]: firstPartLog,
      [`repos/${repo}/actions/jobs/12/logs`]: secondPartLog,
    });

    expect(failed).toBe(false);
    expect(table()).toEqual({ "smoke.check.ts": 4, "text.check.ts": 130 });
    expect(output).toContain("2 check files took, 2.2 minutes in all, in the run at 0123456");
    expect(output).toContain("No time for notebook.check.ts, which count as an average");
  });

  it("reads the branch it's given instead of main", () => {
    const { failed, table } = durations(
      {
        [`repos/${repo}/actions/runs?branch=topic&status=completed`]: {
          workflow_runs: [aRun({ conclusion: "success" })],
        },
        [`repos/${repo}/actions/runs/5/jobs`]: { jobs: [{ id: 12 }] },
        [`repos/${repo}/actions/jobs/12/logs`]: secondPartLog,
      },
      ["topic"],
    );

    expect(failed).toBe(false);
    expect(table()).toEqual({ "text.check.ts": 40 });
  });

  it("writes nothing when the web checks haven't finished a run", () => {
    const { output, failed, table } = durations({
      [`repos/${repo}/actions/runs?branch=main&status=completed`]: {
        workflow_runs: [aRun({ conclusion: "cancelled" })],
      },
    });

    expect(failed).toBe(true);
    expect(output).toContain("The web checks haven't finished a run in CI on main");
    expect(table).toThrow();
  });
});
