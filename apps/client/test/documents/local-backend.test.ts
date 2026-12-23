import { describe, expect, it } from "vitest";
import { isLocalBackend } from "../../src/documents/made-up/local-backend";

describe("a local backend", () => {
  it.each([
    "http://localhost:8787/new/settings",
    "http://127.0.0.1:8787/new/settings",
    "http://[::1]:8787/new/settings",
  ])("serves %s", (address) => {
    expect(isLocalBackend(new URL(address).hostname)).toBe(true);
  });

  it.each([
    "https://foyer.example.workers.dev/new/settings",
    "https://localhost.example.com/new/settings",
    "http://my-mac.local:8787/new/settings",
  ])("doesn't serve %s", (address) => {
    expect(isLocalBackend(new URL(address).hostname)).toBe(false);
  });
});
