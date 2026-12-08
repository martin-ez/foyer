import path from "node:path";
import { describe, expect, it } from "vitest";
import { repo, runWithFakeGh } from "./fake-gh";

const script = path.join(import.meta.dirname, "..", "scripts", "web-checks-results.mjs");
const workflow = ".github/workflows/web-checks.yml";

const failedLog = [
  "2026-12-06T13:19:26.1Z Running 40 tests using 2 workers",
  "2026-12-06T13:19:27.1Z   ✓  1 [ipad] › web-checks/smoke.check.ts:12:5 › opens (3.1s)",
  "2026-12-06T13:25:00.1Z   1) [ipad] › web-checks/turning.check.ts:37:5 › turns a task into a note",
  "2026-12-06T13:25:00.2Z     Error: expect(locator).toBeVisible() failed",
  "2026-12-06T13:25:00.3Z   1 failed",
  "2026-12-06T13:25:00.4Z   39 passed (5.2m)",
  "2026-12-06T13:25:01.1Z ##[error]Process completed with exit code 1.",
].join("\n");

function results(answers: Record<string, unknown>, options: { branch?: string; args?: string[] }) {
  return runWithFakeGh(script, answers, options);
}

function aRun(fields: Record<string, unknown>) {
  return {
    id: 5,
    path: workflow,
    head_sha: "HEAD",
    status: "completed",
    conclusion: "success",
    html_url: "https://github.com/owner/foyer/actions/runs/5",
    ...fields,
  };
}

describe("web-checks-results", () => {
  it("says the web checks haven't run on a branch with only other workflows' runs", () => {
    const { output, failed } = results(
      {
        [`repos/${repo}/actions/runs?branch=topic`]: {
          workflow_runs: [aRun({ path: ".github/workflows/ci.yml" })],
        },
      },
      {},
    );

    expect(failed).toBe(false);
    expect(output).toContain("The web checks haven't run in CI on topic yet.");
  });

  it("prints each part's result, a failed part's failed checks, and how to download their traces", () => {
    const { output, failed } = results(
      {
        [`repos/${repo}/actions/runs?branch=topic`]: {
          workflow_runs: [aRun({ conclusion: "failure" })],
        },
        [`repos/${repo}/actions/runs/5/jobs`]: {
          jobs: [
            { id: 11, name: "Web checks (1 of 4)", conclusion: "success" },
            { id: 12, name: "Web checks (2 of 4)", conclusion: "failure" },
          ],
        },
        [`repos/${repo}/actions/jobs/12/logs`]: failedLog,
        [`repos/${repo}/actions/runs/5/artifacts`]: {
          artifacts: [{ id: 7, name: "web-checks-failures-2" }],
        },
      },
      {},
    );

    expect(failed).toBe(false);
    expect(output).toContain("Web checks on topic");
    expect(output).toContain(": failure");
    expect(output).toContain("Web checks (1 of 4): success");
    expect(output).toContain("Web checks (2 of 4): failure");
    expect(output).toContain(
      "  1) [ipad] › web-checks/turning.check.ts:37:5 › turns a task into a note",
    );
    expect(output).toContain("Error: expect(locator).toBeVisible() failed");
    expect(output).toContain("39 passed (5.2m)");
    expect(output).not.toContain("smoke.check.ts");
    expect(output).not.toContain("exit code 1");
    expect(output).toContain(`gh api repos/${repo}/actions/artifacts/7/zip`);
  });

  it("shows the end of a failed part's log when no check failed in it", () => {
    const { output } = results(
      {
        [`repos/${repo}/actions/runs?branch=topic`]: {
          workflow_runs: [aRun({ conclusion: "failure" })],
        },
        [`repos/${repo}/actions/runs/5/jobs`]: {
          jobs: [{ id: 12, name: "Web checks (2 of 4)", conclusion: "failure" }],
        },
        [`repos/${repo}/actions/jobs/12/logs`]:
          "2026-12-06T13:19:26.1Z Error: Timed out waiting 120000ms from config.webServer.",
        [`repos/${repo}/actions/runs/5/artifacts`]: { artifacts: [] },
      },
      {},
    );

    expect(output).toContain("Error: Timed out waiting 120000ms from config.webServer.");
  });

  it("says when the run is of another commit than the checkout's", () => {
    const { output } = results(
      {
        [`repos/${repo}/actions/runs?branch=topic`]: {
          workflow_runs: [
            aRun({ head_sha: "0123456789abcdef", status: "in_progress", conclusion: null }),
          ],
        },
        [`repos/${repo}/actions/runs/5/jobs`]: { jobs: [] },
      },
      {},
    );

    expect(output).toContain("at 0123456: in_progress");
    expect(output).toContain("That isn't this checkout's commit");
  });

  it("reads the branch it's given instead of the checkout's", () => {
    const { output, failed } = results(
      {
        [`repos/${repo}/actions/runs?branch=main`]: { workflow_runs: [aRun({})] },
        [`repos/${repo}/actions/runs/5/jobs`]: {
          jobs: [{ id: 11, name: "Web checks (1 of 4)", conclusion: "success" }],
        },
      },
      { args: ["main"] },
    );

    expect(failed).toBe(false);
    expect(output).toContain("Web checks on main");
    expect(output).toContain("Web checks (1 of 4): success");
    expect(output).not.toContain("That isn't this checkout's commit");
  });

  it("prints how long each finished part took", () => {
    const { output } = results(
      {
        [`repos/${repo}/actions/runs?branch=topic`]: {
          workflow_runs: [aRun({ status: "in_progress", conclusion: null })],
        },
        [`repos/${repo}/actions/runs/5/jobs`]: {
          jobs: [
            {
              id: 11,
              name: "Web checks (1 of 8)",
              conclusion: "success",
              started_at: "2026-12-06T13:19:00Z",
              completed_at: "2026-12-06T13:25:30Z",
            },
            {
              id: 12,
              name: "Web checks (2 of 8)",
              status: "in_progress",
              conclusion: null,
              started_at: "2026-12-06T13:19:00Z",
              completed_at: null,
            },
          ],
        },
      },
      {},
    );

    expect(output).toContain("Web checks (1 of 8): success, in 6.5 minutes");
    expect(output).toMatch(/Web checks \(2 of 8\): in_progress$/m);
  });
});
