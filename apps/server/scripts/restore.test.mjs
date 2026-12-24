import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { run as runScript, answering as startAnswering } from "./test-backend.mjs";

const script = fileURLToPath(new URL("restore.mjs", import.meta.url));

const latest = "documents/2036-12-28";
const older = "documents/2036-12-21";
const list = { copies: [latest, older] };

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
  it("loads the latest copy, a chunk at a time", async () => {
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
    const { asked } = await run(["--copy", older, "--yes"], list, loaded);

    expect(asked.at(-1)).toEqual({ url: "/restore", copy: older });
  });

  it("rolls back to a moment, and says how to undo it", async () => {
    const at = "2036-12-08T21:30:00.000Z";

    const { code, said, asked } = await run(["--at", at, "--yes"], { generation: "new" });

    expect(code).toBe(0);
    expect(asked).toEqual([{ url: "/restore", at }]);
    expect(said).toContain("new generation is new");
    expect(said).toMatch(/To undo, roll back to \d{4}-/);
  });

  it.each([
    [["--copy", "latest"], `Load the copy ${latest} into the household at`, [{ list: true }]],
    [["--at", "2036-12-08T21:30:00Z"], "Roll the household at", []],
  ])("asks before %j, and restores nothing without a yes", async (args, question, before) => {
    const { code, said, asked } = await run(args, list);

    expect(code).not.toBe(0);
    expect(said).toContain(question);
    expect(asked).toEqual(before.map((body) => ({ url: "/restore", ...body })));
  });

  it("stops when there's no copy to load, or the backend refuses", async () => {
    const none = await run(["--copy", "latest", "--yes"], { copies: [] });
    const refused = await run(["--at", "2036-12-08T21:30:00Z", "--yes"], {
      status: 400,
      text: "Only the last 30 days can be rolled back to.",
    });

    expect(none.code).toBe(1);
    expect(none.said).toContain("There are no finished copies of the household.");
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
