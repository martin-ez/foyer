import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { run as runScript, answering as startAnswering } from "./test-backend.mjs";

const script = fileURLToPath(new URL("switch.mjs", import.meta.url));

const standing = {
  frozenAt: null,
  switchedAt: null,
  wentBackAt: null,
  devices: 0,
  owesGoogle: false,
  notReady: null,
};

let backend;

afterEach(() => backend?.close());

async function run(args, ...answers) {
  backend = await startAnswering(...answers);
  const settings = { FOYER_BACKEND_URL: backend.address, RESTORE_TOKEN: "secret" };
  const { code, said } = await runScript(script, args, settings);
  return { code, said, asked: backend.asked.map(({ url, body }) => ({ url, ...body })) };
}

describe("the switch script", () => {
  it("says how the household stands", async () => {
    const before = { ...standing, devices: 3, owesGoogle: true, notReady: "Not converted yet." };

    const { code, said, asked } = await run(["status"], before);

    expect(code).toBe(0);
    expect(asked).toEqual([{ url: "/switch", step: "status" }]);
    for (const part of [
      "Today's app opens at Foyer's usual address.",
      "Today's Foyer can be changed.",
      "3 devices have today's Foyer open.",
      "Something still waits to be written to Google.",
      "Not converted yet.",
    ]) {
      expect(said).toContain(part);
    }
  });

  it.each([
    [["freeze"], { step: "freeze", anyway: false }, { frozenAt: 1 }, "is frozen, since"],
    [["freeze", "--anyway"], { step: "freeze", anyway: true }, { frozenAt: 1 }, "is frozen"],
    [["unfreeze"], { step: "unfreeze" }, {}, "can be changed."],
    [["switch"], { step: "switch" }, { frozenAt: 1, switchedAt: 2 }, "switched to the new app at"],
    [["go-back"], { step: "go-back" }, { wentBackAt: 3 }, "/since-the-switch.html"],
  ])("takes the step in %j, and says how it left things", async (args, body, after, says) => {
    const { code, said, asked } = await run([...args, "--yes"], { ...standing, ...after });

    expect(code).toBe(0);
    expect(asked).toEqual([{ url: "/switch", ...body }]);
    expect(said).toContain(says);
  });

  it("waits until the copy is made, and says how to load it", async () => {
    const copying = { copying: "2036-12-20-2" };

    const { code, said, asked } = await run(["copy"], copying, copying, { done: "2036-12-20-2" });

    expect(code).toBe(0);
    expect(asked.map(({ start }) => start)).toEqual([true, undefined, undefined]);
    expect(said).toContain("--copy 2036-12-20-2");
  });

  it("stops at what the backend refuses", async () => {
    const problem = "Freeze today's store first.";

    const { code, said } = await run(["switch", "--yes"], { status: 409, text: problem });

    expect(code).toBe(1);
    expect(said).toContain(problem);
  });

  it("changes nothing without a yes, or a step it knows", async () => {
    const unsure = await run(["switch"]);
    const unknown = await run(["jump"]);

    expect(unsure.code).not.toBe(0);
    expect(unknown.said).toContain("Say which step");
    expect([...unsure.asked, ...unknown.asked]).toEqual([]);
  });
});
