import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Shadow } from "../src/design/tokens";

let platform = "web";
vi.mock("react-native", async () => {
  const web = await import("react-native-web");
  return {
    ...web,
    Platform: {
      ...web.Platform,
      get OS() {
        return platform;
      },
    },
  };
});
const { Animated } = await import("react-native");
const { shadowsAlong, useLift } = await import("../src/design/motion");

const atRest: Shadow[] = [
  { x: 0, y: 0, blur: 0, colour: "rgba(60, 48, 30, 0)" },
  { x: 0, y: 0, blur: 0, colour: "rgba(60, 48, 30, 0)" },
];
const lifted: Shadow[] = [
  { x: 0, y: 14, blur: 28, colour: "rgba(60, 48, 30, 0.4)" },
  { x: 0, y: 4, blur: 8, colour: "rgba(60, 48, 30, 0.2)" },
];

function now(moving: unknown): unknown {
  if (moving instanceof Animated.Node) {
    return (moving as unknown as { __getValue: () => unknown }).__getValue();
  }
  if (Array.isArray(moving)) return moving.map(now);
  if (moving !== null && typeof moving === "object") {
    return Object.fromEntries(Object.entries(moving).map(([key, value]) => [key, now(value)]));
  }
  return moving;
}

function shadowsAt(at: number) {
  const value = new Animated.Value(at);
  return now(shadowsAlong(value, [0, 1], [atRest, lifted]));
}

describe("shadows that a value moves", () => {
  it("moves every shadow on the web, as CSS with its alphas in percent", () => {
    platform = "web";

    expect(shadowsAt(0)).toBe(
      "0px 0px 0px 0px rgba(60, 48, 30, 0%), 0px 0px 0px 0px rgba(60, 48, 30, 0%)",
    );
    expect(shadowsAt(0.5)).toBe(
      "0px 7px 14px 0px rgba(60, 48, 30, 20%), 0px 2px 4px 0px rgba(60, 48, 30, 10%)",
    );
    expect(shadowsAt(1)).toBe(
      "0px 14px 28px 0px rgba(60, 48, 30, 40%), 0px 4px 8px 0px rgba(60, 48, 30, 20%)",
    );
  });

  it("moves through every stop, holding where the next stop is the same", () => {
    platform = "web";
    const value = new Animated.Value(0);
    const shadows = shadowsAlong(value, [0, 0.35, 1], [atRest, lifted, lifted]);
    const liftedShadows =
      "0px 14px 28px 0px rgba(60, 48, 30, 40%), 0px 4px 8px 0px rgba(60, 48, 30, 20%)";

    value.setValue(0.35);
    expect(now(shadows)).toBe(liftedShadows);
    value.setValue(0.7);
    expect(now(shadows)).toBe(liftedShadows);
  });

  it("moves every shadow on the iPad, as shadows whose numbers and colours move", () => {
    platform = "ios";

    expect(shadowsAt(0.5)).toEqual([
      {
        offsetX: 0,
        offsetY: 7,
        blurRadius: 14,
        spreadDistance: 0,
        color: "rgba(60, 48, 30, 0.2)",
        inset: undefined,
      },
      {
        offsetX: 0,
        offsetY: 2,
        blurRadius: 4,
        spreadDistance: 0,
        color: "rgba(60, 48, 30, 0.1)",
        inset: undefined,
      },
    ]);
  });
});

let liftNow: ReturnType<typeof useLift> = null;

function Lifted({ held }: { held: boolean }) {
  liftNow = useLift(held, { rest: "printed" });
  return null;
}

function liftOf(held: boolean) {
  renderToString(createElement(Lifted, { held }));
  return liftNow;
}

describe("something lifted", () => {
  it("casts the lifted shadow while it's held", () => {
    platform = "web";

    const lift = liftOf(true);

    expect(now(lift?.boxShadow)).toBe(
      "0px 14px 28px 0px rgba(60, 48, 30, 22%), 0px 4px 8px 0px rgba(60, 48, 30, 14%)",
    );
  });
});
