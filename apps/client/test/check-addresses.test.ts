import { afterEach, describe, expect, it, vi } from "vitest";
import { checksBackendAt, expoServerAddress } from "../web-checks/addresses";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("checksBackendAt", () => {
  it("gives the port it's asked for", () => {
    vi.stubEnv("CHECKS_BACKEND_PORT", undefined);
    expect(checksBackendAt(8788)).toBe("http://localhost:8788");
  });

  it("gives the port in CHECKS_BACKEND_PORT instead when it's set", () => {
    vi.stubEnv("CHECKS_BACKEND_PORT", "8798");
    expect(checksBackendAt(8788)).toBe("http://localhost:8798");
  });
});

describe("expoServerAddress", () => {
  it("gives Expo's usual port", () => {
    vi.stubEnv("RCT_METRO_PORT", undefined);
    expect(expoServerAddress()).toBe("http://localhost:8081");
  });

  it("gives the port in RCT_METRO_PORT when it's set", () => {
    vi.stubEnv("RCT_METRO_PORT", "8091");
    expect(expoServerAddress()).toBe("http://localhost:8091");
  });
});
