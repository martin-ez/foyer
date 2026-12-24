import { describe, expect, it, vi } from "vitest";
import { wordsIn } from "../../../src/documents/frame/words-shape";
import { asElement, PretendView } from "./pretend-ipad";

vi.mock("expo", async () => (await import("./pretend-ipad")).expo);
vi.mock("react-native", async () => (await import("./pretend-ipad")).reactNative);

const nameStyle = { fontFamily: "Gabarito", fontSize: 21, fontWeight: "600", lineHeight: 28 };

function named(words: string, offsetWidth: number) {
  const text = Object.assign(new PretendView({}), { textContent: words });
  return asElement(Object.assign(new PretendView({ style: nameStyle }, [text]), { offsetWidth }));
}

describe("the words of a name on the iPad", () => {
  it("lie as they're drawn, by the styles of the name and of the words in it", () => {
    const text = new PretendView({ style: [{ fontSize: 10 }, { letterSpacing: 1 }] });
    const name = new PretendView({ style: nameStyle }, [text]);
    Object.assign(text, { textContent: "Order seeds" });
    Object.assign(name, { offsetWidth: 40 });

    expect(wordsIn(asElement(name))).toEqual({
      size: 10,
      lineHeight: 28,
      width: 30,
      lines: [30, 30],
    });
  });

  it("are on one line in a view that's as wide as they are, but for part of a point", () => {
    expect(wordsIn(named("Order seeds", 115)).lines).toEqual([115.5]);
  });

  it("have some width even when there are none", () => {
    expect(wordsIn(named("", 0)).width).toBe(1);
  });
});
