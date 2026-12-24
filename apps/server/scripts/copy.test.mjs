import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { run as runScript, answering as startAnswering } from "./test-backend.mjs";

const script = fileURLToPath(new URL("copy.mjs", import.meta.url));

let backend;

afterEach(() => backend?.close());

async function run(args, ...answers) {
  backend = await startAnswering(...answers);
  const settings = { FOYER_BACKEND_URL: backend.address, RESTORE_TOKEN: "secret" };
  return { ...(await runScript(script, args, settings)), asked: backend.asked };
}

const copying = { copying: "documents/2036-12-28" };

describe("the copy script", () => {
  it("starts a copy, waits until it's done, and says how to load it", async () => {
    const { code, said, asked } = await run([], copying, copying, { done: copying.copying });

    expect(code).toBe(0);
    expect(asked.map(({ url, body }) => [url, body])).toEqual([
      ["/copy", { start: true }],
      ["/copy", {}],
      ["/copy", {}],
    ]);
    expect(asked[0].token).toBe("Bearer secret");
    expect(said).toContain("run the restore script with --copy documents/2036-12-28.");
  });

  it("says why a copy can't be made", async () => {
    const { code, said } = await run([], { status: 409, text: "This backend makes no copies." });

    expect(code).toBe(1);
    expect(said).toContain("This backend makes no copies.");
  });

  it("asks the backend nothing when it's given an argument", async () => {
    const { code, asked } = await run(["documents/2036-12-28"]);

    expect(code).toBe(1);
    expect(asked).toEqual([]);
  });
});
