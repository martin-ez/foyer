import { describe, expect, it, vi } from "vitest";
import type { LineTyping } from "../src/text/line-typing";

vi.mock("react-native", () => import("react-native-web"));
const { TypingStrips } = await import("../src/text/typing-strip");

const typing = (name: string) => ({ name }) as unknown as LineTyping;

describe("TypingStrips", () => {
  it("acts on no lines until some show it", () => {
    expect(new TypingStrips().now()).toBeNull();
  });

  it("acts on the lines that showed it last, and tells who follows it", () => {
    const strips = new TypingStrips();
    const told = vi.fn();
    strips.subscribe(told);
    const page = typing("page");
    const list = typing("list");

    strips.show({}, page);
    strips.show({}, list);

    expect(strips.now()).toBe(list);
    expect(told).toHaveBeenCalledTimes(2);
  });

  it("is taken off only by the lines it's on", () => {
    const strips = new TypingStrips();
    const page = {};
    const list = {};
    strips.show(page, typing("page"));
    strips.show(list, typing("list"));

    strips.hide(page);
    expect(strips.now()).not.toBeNull();
    strips.hide(list);
    expect(strips.now()).toBeNull();
  });

  it("stops telling those who stopped following it", () => {
    const strips = new TypingStrips();
    const told = vi.fn();
    const stop = strips.subscribe(told);

    stop();
    strips.show({}, typing("page"));

    expect(told).not.toHaveBeenCalled();
  });
});
