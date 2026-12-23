import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { run as runScript, answering as startAnswering } from "./test-backend.mjs";

const script = fileURLToPath(new URL("restore.mjs", import.meta.url));

const before = { copies: ["2036-12-14", "2036-12-07"], hasSwitched: false };
const after = { copies: ["documents/2036-12-28"], hasSwitched: true };

let backend;

afterEach(() => backend?.close());

async function run(args, ...answers) {
  backend = await startAnswering(...answers);
  const settings = { FOYER_BACKEND_URL: backend.address, RESTORE_TOKEN: "secret" };
  const { code, said } = await runScript(script, args, settings);
  return { code, said, asked: backend.asked.map(({ url, body }) => ({ url, ...body })) };
}

const loading = { loaded: 1, chunks: 2, done: false };
const loaded = { loaded: 2, chunks: 2, done: true };

describe("the restore script", () => {
  it.each([
    ["today's", before, "2036-12-14"],
    ["the new app's", after, "documents/2036-12-28"],
  ])("loads the latest copy of %s store while the household uses it", async (_, list, latest) => {
    const { code, said, asked } = await run(["--copy", "latest", "--yes"], list, loading, loaded);

    expect(code).toBe(0);
    expect(asked).toEqual([
      { url: "/restore", list: true },
      { url: "/restore", copy: latest },
      { url: "/restore", copy: latest },
    ]);
    expect(said).toContain("Loaded 1 of 2 chunks.");
    expect(said).toContain(`Loaded ${latest}.`);
  });

  it("loads the copy it's given the name of", async () => {
    const { asked } = await run(["--copy", "2036-12-07", "--yes"], before, loaded);

    expect(asked.at(-1)).toEqual({ url: "/restore", copy: "2036-12-07" });
  });

  it("rolls back to a moment, and says how to undo it", async () => {
    const at = "2036-12-08T21:30:00.000Z";

    const { code, said, asked } = await run(["--at", at, "--yes"], after, { generation: "new" });

    expect(code).toBe(0);
    expect(asked.at(-1)).toEqual({ url: "/restore", at });
    expect(said).toContain("new generation is new");
    expect(said).toMatch(/To undo, roll back to \d{4}-/);
  });

  it.each([
    [["--copy", "latest"], before, "Load the copy 2036-12-14 into today's store at"],
    [["--copy", "latest"], after, "Load the copy documents/2036-12-28 into the new app's store at"],
    [["--at", "2036-12-08T21:30:00Z"], before, "Roll today's store at"],
    [["--at", "2036-12-08T21:30:00Z"], after, "Roll the new app's store at"],
  ])("asks before %j, and restores nothing without a yes", async (args, list, question) => {
    const { code, said, asked } = await run(args, list);

    expect(code).not.toBe(0);
    expect(said).toContain(question);
    expect(asked).toEqual([{ url: "/restore", list: true }]);
  });

  it("stops when there's no copy to load, or the backend refuses", async () => {
    const none = await run(["--copy", "latest", "--yes"], { copies: [], hasSwitched: true });
    const refused = await run(["--at", "2036-12-08T21:30:00Z", "--yes"], after, {
      status: 400,
      text: "Only the last 30 days can be rolled back to.",
    });

    expect(none.code).toBe(1);
    expect(none.said).toContain("There are no finished copies of the new app's store.");
    expect(refused.code).toBe(1);
    expect(refused.said).toContain("Only the last 30 days");
  });

  it.each([[[]], [["--at", "2036-12-08T21:30:00Z", "--copy", "latest"]], [["--at", "Tuesday"]]])(
    "asks the backend nothing when it's run with %j",
    async (args) => {
      const { code, asked } = await run(args);

      expect(code).toBe(1);
      expect(asked).toEqual([]);
    },
  );
});
