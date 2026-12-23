import { afterEach, beforeEach, expect, it, vi } from "vitest";

const secondsUntilForgotten = 10;
const secondsUntilExpired = 60;

const secondsNow = () => Date.now() / 1000;

function startBackendThatForgetsWhenIdle() {
  let running = true;
  let lastRequestAt = 0;
  let codeGivenAt = null;
  const forgetWhenIdle = () => {
    if (secondsNow() - lastRequestAt >= secondsUntilForgotten) codeGivenAt = null;
  };
  vi.stubGlobal("fetch", async (address) => {
    if (!running) throw new TypeError("fetch failed");
    forgetWhenIdle();
    lastRequestAt = secondsNow();
    if (new URL(address).pathname !== "/auth/dev") return new Response(null, { status: 404 });
    codeGivenAt = secondsNow();
    const headers = { Location: "foyer://signed-in?code=one-time-code" };
    return new Response(null, { status: 302, headers });
  });
  return {
    stop: () => {
      running = false;
    },
    takesTheCode: () => {
      forgetWhenIdle();
      return codeGivenAt !== null && secondsNow() - codeGivenAt < secondsUntilExpired;
    },
  };
}

function runScript() {
  const run = { printed: "", ended: null };
  const print = (text) => {
    run.printed += `${text}\n`;
  };
  vi.spyOn(console, "log").mockImplementation(print);
  vi.spyOn(console, "error").mockImplementation(print);
  vi.spyOn(process, "exit").mockImplementation((status) => {
    run.ended ??= status;
    throw new Error("The script exited");
  });
  vi.resetModules();
  import("../../../scripts/sign-in-ipad.mjs").then(
    () => {
      run.ended = 0;
    },
    (error) => {
      run.ended ??= error;
    },
  );
  return run;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function untilTheCodeShows(run) {
  await vi.waitFor(() => expect(run.printed).toContain("Scan this"), { interval: 1 });
}

it("keeps the code working for the minute it's valid, then says it has expired", async () => {
  const backend = startBackendThatForgetsWhenIdle();
  const run = runScript();
  await untilTheCodeShows(run);

  await vi.advanceTimersByTimeAsync(55_000);
  expect(backend.takesTheCode()).toBe(true);
  expect(run.ended).toBeNull();

  await vi.advanceTimersByTimeAsync(5_000);
  expect(run.ended).toBe(0);
  expect(run.printed).toContain("The code has expired");
});

it("fails, saying so, when the backend stops before the code expires", async () => {
  const backend = startBackendThatForgetsWhenIdle();
  const run = runScript();
  await untilTheCodeShows(run);

  backend.stop();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(run.ended).toBe(1);
  expect(run.printed).toContain("The local backend stopped");
});
