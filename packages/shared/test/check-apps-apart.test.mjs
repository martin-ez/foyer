import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const script = path.join(import.meta.dirname, "../../../scripts/check-apps-apart.mjs");

function check(files) {
  const folder = mkdtempSync(path.join(tmpdir(), "foyer-apart-"));
  execFileSync("git", ["init", "--quiet"], { cwd: folder });
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    writeFileSync(path.join(folder, file), text);
  }
  const run = spawnSync(process.execPath, [script, folder], { encoding: "utf8" });
  return { passed: run.status === 0, report: run.stderr };
}

describe("check-apps-apart", () => {
  it.each([
    ["an import", 'import { Item } from "../documents/item";'],
    ["an import of nothing", 'import "../documents/item";'],
    ["an import as it runs", 'const item = await import("../documents/item");'],
    ["a require", 'const item = require("../documents/item");'],
    ["an export", 'export * from "../documents/item";'],
    ["a type's import", 'type Item = import("../documents/item").Item;'],
    ["a mock", 'vi.mock("../documents/item", () => ({}));'],
    ["the new app's part of the shared package", 'import { a } from "@foyer/shared/documents";'],
    [
      "the new app's contracts",
      'import { ItemSchema } from "@foyer/shared/gen/foyer/documents/v1/item_pb";',
    ],
  ])("fails on %s in today's app that names the new app's code", (_, line) => {
    const { passed, report } = check({ "apps/client/src/tasks/row.tsx": `\n${line}\n` });

    expect(passed).toBe(false);
    expect(report).toContain(
      "apps/client/src/tasks/row.tsx:2 is today's app, and uses the new app",
    );
  });

  it.each([
    ["apps/client/src/documents/page.tsx", 'import { Row } from "../tasks/row";'],
    ["apps/client/src/documents/page.tsx", 'import { colours } from "../design/tokens";'],
    ["apps/client/src/documents/page.tsx", 'import { newId } from "@foyer/shared";'],
    [
      "apps/client/src/documents/page.tsx",
      'import { ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";',
    ],
    ["apps/client/web-checks/documents/page.check.ts", 'import { openCard } from "../moving";'],
    ["apps/server/src/documents/store.ts", 'import { itemRow } from "../rows";'],
    ["apps/server/test/documents/store.test.ts", 'import { rows } from "../../src/rows";'],
    ["packages/shared/src/documents/item.ts", 'import { pageSize } from "../page";'],
    ["packages/shared/proto/foyer/documents/v1/item.proto", 'import "foyer/item/v1/item.proto";'],
  ])("fails on %s when it says %s", (file, line) => {
    const { passed, report } = check({ [file]: line });

    expect(passed).toBe(false);
    expect(report).toContain(`${file}:1 is the new app, and uses today's app`);
  });

  it("passes the shared parts in both apps", () => {
    const { report } = check({
      "apps/client/src/shell/household.tsx": 'import { checkSession } from "../session/session";',
      "apps/client/src/documents/session.ts": [
        'import { checkSession } from "../session/session";',
        'import { problemFromSignIn } from "../session/sign-in";',
        'import { SessionService } from "@foyer/shared/gen/foyer/session/v1/session_pb";',
      ].join("\n"),
      "packages/shared/src/index.ts": 'export { newId } from "./id";',
      "packages/shared/src/documents/index.ts": 'export { newId } from "../id";',
      "packages/shared/proto/foyer/documents/v1/item.proto":
        'import "foyer/member/v1/member.proto";',
    });

    expect(report).toBe("");
  });

  it("lets a shared part use today's code, but never the new app's", () => {
    const { report } = check({
      "apps/server/src/signed-in.ts": [
        'import type { Household } from "./household";',
        'import { store } from "./documents/store";',
      ].join("\n"),
    });

    expect(report).toContain(
      "apps/server/src/signed-in.ts:2 is a shared part, and uses the new app",
    );
    expect(report).not.toContain("signed-in.ts:1");
  });

  it("lets the apps' starting points and the conversion use both", () => {
    const both = ['import { a } from "./household";', 'import { b } from "./documents/store";'];
    const { report } = check({
      "apps/client/index.web.tsx": [
        'import { startHousehold } from "./src/shell/household";',
        'import("./src/documents/start");',
      ].join("\n"),
      "apps/server/src/index.ts": both.join("\n"),
      "apps/server/src/conversion/items.ts": both.join("\n").replaceAll("./", "../"),
    });

    expect(report).toBe("");
  });

  it("leaves comments, other packages and each app's own code alone", () => {
    const { report } = check({
      "apps/client/src/tasks/row.tsx": [
        '// The new app has "../documents/row".',
        'import { View } from "react-native";',
        'import { colours } from "../design/tokens";',
      ].join("\n"),
      "apps/client/src/documents/page.tsx": [
        'import { View } from "react-native";',
        'import { colours } from "./design/tokens";',
      ].join("\n"),
    });

    expect(report).toBe("");
  });
});
