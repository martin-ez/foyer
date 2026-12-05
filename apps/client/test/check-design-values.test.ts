import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const script = path.join(import.meta.dirname, "..", "scripts", "check-design-values.mjs");

function check(files: Record<string, string>): { passed: boolean; report: string } {
  const source = mkdtempSync(path.join(tmpdir(), "design-values-"));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(source, file)), { recursive: true });
    writeFileSync(path.join(source, file), text);
  }
  const run = spawnSync(process.execPath, [script, source], { encoding: "utf8" });
  return { passed: run.status === 0, report: run.stderr };
}

describe("check-design-values", () => {
  it("passes views that take their values from the design, and zeros", () => {
    const { passed } = check({
      "tasks/row.tsx": [
        "const styles = StyleSheet.create({",
        "  row: { gap: spacing.medium, padding: 0, borderBottomWidth: lines.border },",
        "  title: { ...text.itemTitle, color: colours.faint },",
        "});",
      ].join("\n"),
    });
    expect(passed).toBe(true);
  });

  it("passes the values written in the design folder", () => {
    const { passed } = check({
      "design/tokens.ts":
        'export const colours = { page: "#FBF8F1" };\nexport const gap = { gap: 8 };',
    });
    expect(passed).toBe(true);
  });

  it("fails on each colour, font, type size, spacing, corner and line width a view writes", () => {
    const { passed, report } = check({
      "tasks/row.tsx": [
        "const styles = StyleSheet.create({",
        '  title: { fontSize: 15, color: "#2B2823" },',
        '  name: { fontFamily: "monospace", backgroundColor: "white" },',
        "  row: { paddingHorizontal: 12, borderRadius: 3, borderWidth: 1.5 },",
        "});",
        "const rule = <Line strokeWidth={1.5} />;",
      ].join("\n"),
    });
    expect(passed).toBe(false);
    for (const found of [
      "tasks/row.tsx:2 writes a font or type size",
      "tasks/row.tsx:2 writes a colour",
      "tasks/row.tsx:3 writes a font or type size",
      "tasks/row.tsx:3 writes a named colour",
      "tasks/row.tsx:4 writes a spacing",
      "tasks/row.tsx:4 writes a corner or line width",
      "tasks/row.tsx:6 writes a line width",
    ]) {
      expect(report).toContain(found);
    }
  });

  it("leaves comments alone", () => {
    const { passed } = check({
      "tasks/row.tsx": "// The row's colour was #2B2823, with padding: 12.\n",
    });
    expect(passed).toBe(true);
  });
});
