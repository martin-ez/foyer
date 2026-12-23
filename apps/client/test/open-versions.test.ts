import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { versionsToOpen } from "../open-checks/versions";

const repository = path.join(__dirname, "../../..");

beforeEach(() => {
  vi.stubEnv("CHECKS_BACKEND_PORT", undefined);
  vi.stubEnv("OPEN_AGAINST", undefined);
  vi.stubEnv("OPEN_AGAINST_CHECKOUT", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("versionsToOpen", () => {
  it("gives only this checkout when there's nothing to compare it with", () => {
    expect(versionsToOpen()).toEqual([
      {
        name: "this checkout",
        checkout: repository,
        webApp: path.join(repository, "apps/client/open-checks/export"),
        backend: "http://localhost:8791",
      },
    ]);
  });

  it("gives the commit to compare with first, with files and a backend of its own", () => {
    vi.stubEnv("OPEN_AGAINST", "origin/main");
    vi.stubEnv("OPEN_AGAINST_CHECKOUT", "/tmp/main");

    const [main, change] = versionsToOpen();

    expect(main).toEqual({
      name: "origin/main",
      checkout: "/tmp/main",
      webApp: "/tmp/main/apps/client/dist",
      backend: "http://localhost:8792",
    });
    expect(change?.name).toBe("this checkout");
  });

  it("keeps the two backends apart on the port in CHECKS_BACKEND_PORT", () => {
    vi.stubEnv("CHECKS_BACKEND_PORT", "8798");
    vi.stubEnv("OPEN_AGAINST", "origin/main");
    vi.stubEnv("OPEN_AGAINST_CHECKOUT", "/tmp/main");

    expect(versionsToOpen().map((version) => version.backend)).toEqual([
      "http://localhost:8799",
      "http://localhost:8798",
    ]);
  });
});
