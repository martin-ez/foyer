import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { run as runScript, answering as startAnswering } from "./test-backend.mjs";

const script = fileURLToPath(new URL("convert.mjs", import.meta.url));
const checked = (passed) => ({
  done: true,
  checks: [
    { name: "The words match", passed: true },
    { name: "The ink matches", passed },
  ],
});

let backend;

afterEach(() => backend?.close());

async function answering(...answers) {
  backend = await startAnswering(...answers);
  return backend;
}

const run = (args, env) => runScript(script, args, env);

const settings = (address) => ({ FOYER_BACKEND_URL: address, RESTORE_TOKEN: "secret" });

describe("the convert script", () => {
  it("takes every step, then says which checks passed and where the report is", async () => {
    const { asked, address } = await answering(
      { doing: "rows", left: 1 },
      { doing: "ink", left: 7 },
      { doing: "ink", left: 2 },
      checked(true),
    );

    const { code, said } = await run(["--yes", "--calendar-pages", "Home"], settings(address));

    expect(code).toBe(0);
    expect(said).toContain("✓ The words match");
    expect(said).toContain(`${address}/conversion.html`);
    expect(asked.map(({ body }) => body)).toEqual([{ start: "Home" }, {}, {}, {}]);
    for (const { method, url, token } of asked) {
      expect({ method, url, token }).toEqual({
        ...{ method: "POST", url: "/convert", token: "Bearer secret" },
      });
    }
  });

  it("fails when a check does, unless it's told not to", async () => {
    const { address } = await answering(checked(false), checked(false));

    const strict = await run(["--yes"], settings(address));
    const lenient = await run(["--yes", "--allow-failed"], settings(address));

    expect(strict.said).toContain("✕ The ink matches");
    expect(strict.code).toBe(1);
    expect(lenient.said).toContain("✕ The ink matches");
    expect(lenient.code).toBe(0);
  });

  it("stops at what the backend says is wrong", async () => {
    const problem = "Today's Foyer changed while it was being converted. Convert it again.";
    const { address } = await answering({ doing: "rows", left: 1 }, { status: 409, text: problem });

    const { code, said } = await run(["--yes"], settings(address));

    expect(code).toBe(1);
    expect(said).toContain(problem);
  });

  it("tries again when the backend can't answer for a moment", async () => {
    const { address } = await answering({ status: 503, text: "" }, checked(true));

    expect((await run(["--yes"], settings(address))).code).toBe(0);
  });

  it("waits out what answers in a new deployment's place", async () => {
    const { address } = await answering(
      { status: 404, text: "There is nothing here yet" },
      { doing: "rows", left: 1 },
      { status: 401, text: "That isn't the restore token." },
      checked(true),
    );

    const spreading = { ...settings(address), DEPLOY_SPREADS_FOR_SECONDS: "60" };
    const { code, said } = await run(["--yes"], spreading);

    expect(code).toBe(0);
    expect(said).toContain("✓ The ink matches");
  });

  it("gives up on a new deployment that never answers", async () => {
    const { address } = await answering();

    const spreading = { ...settings(address), DEPLOY_SPREADS_FOR_SECONDS: "1" };
    const { code, said } = await run(["--yes"], spreading);

    expect(code).toBe(1);
    expect(said).toContain("No more.");
  });

  it("stops at once when a backend that isn't new refuses the token", async () => {
    const { asked, address } = await answering({ status: 401, text: "Not the token." });

    const { code, said } = await run(["--yes"], settings(address));

    expect(code).toBe(1);
    expect(said).toContain("Not the token.");
    expect(asked).toHaveLength(1);
  });

  it("says what's missing before it asks for anything", async () => {
    const { asked, address } = await answering();

    const nowhere = await run(["--yes"], { RESTORE_TOKEN: "secret" });
    const nothing = await run(["--yes"], { FOYER_BACKEND_URL: address });

    expect(nowhere.said).toContain("Set FOYER_BACKEND_URL");
    expect(nothing.said).toContain("Set RESTORE_TOKEN");
    expect([nowhere.code, nothing.code]).toEqual([1, 1]);
    expect(asked).toEqual([]);
  });
});
