import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { forgetPaperApp } from "../../src/documents/paper-app";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("deletes what the paper app kept in the browser, and nothing else, once the page is still", () => {
  const databases = new Set(["foyer", "foyer-documents-alex"]);
  vi.stubGlobal("indexedDB", { deleteDatabase: (name: string) => databases.delete(name) });

  forgetPaperApp();
  expect(databases.has("foyer")).toBe(true);
  vi.runAllTimers();

  expect([...databases]).toEqual(["foyer-documents-alex"]);
});

it("goes on in a browser that keeps nothing", () => {
  vi.stubGlobal("indexedDB", undefined);

  forgetPaperApp();

  expect(() => vi.runAllTimers()).not.toThrow();
});
