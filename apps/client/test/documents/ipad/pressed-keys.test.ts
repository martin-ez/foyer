import { describe, expect, it, vi } from "vitest";
import type { PageKey } from "../../../src/documents/frame/key";
import { followKeys } from "../../../src/documents/frame/page-keys";
import { followPressed, pressOnPage } from "../../../src/documents/ipad/pressed-keys";

const escapeKey = {
  key: "Escape",
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  repeat: false,
};

describe("a key pressed on the iPad's page", () => {
  it("is heard by all who follow, who know whether it already did something", () => {
    const heard: (string | boolean)[] = [];
    const stops = [
      followKeys((key) => {
        heard.push(key.key, key.defaultPrevented);
        key.preventDefault();
      }),
      followKeys((key) => heard.push(key.defaultPrevented)),
    ];

    pressOnPage(escapeKey);

    expect(heard).toEqual(["Escape", false, true]);
    for (const stop of stops) stop();
  });

  it("isn't heard any longer once following it stopped", () => {
    const pressed = vi.fn<(key: PageKey) => void>();
    followKeys(pressed)();

    pressOnPage(escapeKey);

    expect(pressed).not.toHaveBeenCalled();
  });

  it("is heard by the field someone types in before the page", () => {
    const heard: string[] = [];
    const stops = [
      followKeys((key) => heard.push(key.defaultPrevented ? "page, once done" : "page")),
      followPressed((key) => {
        heard.push("field");
        key.preventDefault();
      }, true),
    ];

    pressOnPage(escapeKey);

    expect(heard).toEqual(["field", "page, once done"]);
    for (const stop of stops) stop();
  });
});
