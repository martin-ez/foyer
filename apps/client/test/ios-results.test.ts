import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

const script = path.join(import.meta.dirname, "../ios-checks/results.py");

type Flow = { name: string; failure?: string };

const fileOf = (name: string) => `ios-checks/documents/${name.toLowerCase()}.yaml`;

function reportOf(flows: Flow[]): string {
  const report = path.join(mkdtempSync(path.join(tmpdir(), "ios-results-")), "report.xml");
  const cases = flows.map(({ name, failure }) => {
    const flow = `<testcase id="${name}" name="${name}" file="${fileOf(name)}"`;
    return failure ? `${flow}><failure>${failure}</failure></testcase>` : `${flow}/>`;
  });
  writeFileSync(
    report,
    `<?xml version='1.0' encoding='UTF-8'?><testsuites><testsuite>${cases.join("")}</testsuite></testsuites>`,
  );
  return report;
}

const run = (...args: string[]) =>
  execFileSync("python3", [script, ...args], { encoding: "utf8" }).trim();

it("says how each flow went, with the reason one failed on one line", () => {
  const report = reportOf([
    { name: "Write" },
    { name: "Offline", failure: "Assertion is false:\n &quot;Offline&quot; is visible" },
  ]);

  expect(run("summary", report)).toBe(
    '- **Passed:** Write\n- **Failed:** Offline (`Assertion is false: "Offline" is visible`)',
  );
});

it("says what a flow that passed on another try failed on before", () => {
  const first = reportOf([{ name: "Write" }, { name: "Offline", failure: "Too slow" }]);
  const second = reportOf([{ name: "Offline" }]);

  expect(run("summary", first, second)).toBe(
    "- **Passed:** Write\n- **Passed on another try:** Offline (`Too slow`)",
  );
});

it("says nothing when no try got as far as a report", () => {
  expect(run("summary", path.join(tmpdir(), "no-such-report.xml"))).toBe("");
});

it("names the files of the flows whose last try failed", () => {
  const first = reportOf([
    { name: "Write", failure: "Too slow" },
    { name: "Moving", failure: "Too slow" },
    { name: "Offline" },
  ]);
  const second = reportOf([{ name: "Write" }, { name: "Moving", failure: "Still too slow" }]);

  expect(run("failed", first)).toBe(`${fileOf("Write")}\n${fileOf("Moving")}`);
  expect(run("failed", first, second)).toBe(fileOf("Moving"));
});
