import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { elementUnder, followDown, followPointers } from "../../src/frame/page-pointers";
import { leavesTaps, leaveTaps, takeFinger } from "../../src/frame/taken-finger";
import { completePointerEvents, hearsPointers } from "../../src/ipad/pointers";
import { followTogether } from "../../src/pictures/fingers-together";
import { asElement, iPad, PretendView } from "./pretend-ipad";

vi.mock("expo", async () => (await import("./pretend-ipad")).expo);

type OfPointer = "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel";

function onScreen(name: OfPointer, nativeEvent: object, target = new PretendView()) {
  const event = Object.assign(new Event(name), { nativeEvent });
  Object.defineProperty(event, "target", { value: target });
  hearsPointers[name]?.(event as never);
}

beforeAll(completePointerEvents);

beforeEach(() => {
  iPad.holdsTouches = false;
});

describe("a finger on the iPad's screen", () => {
  it("is followed wherever it goes, until it's lifted or taken away", () => {
    const [moves, ends]: [number[][], number[]] = [[], []];
    followPointers({
      moved: ({ pointerId, clientX, clientY }) => moves.push([pointerId, clientX, clientY]),
      ended: ({ pointerId }) => ends.push(pointerId),
    });

    onScreen("onPointerMove", { pointerId: 1, clientX: 40, clientY: 60 });
    onScreen("onPointerMove", { pointerId: 2, clientX: 300, clientY: 9 });
    onScreen("onPointerUp", { pointerId: 1 });
    onScreen("onPointerCancel", { pointerId: 2 });

    expect(moves).toEqual([
      [1, 40, 60],
      [2, 300, 9],
    ]);
    expect(ends).toEqual([1, 2]);
  });

  it("is down whenever something hears that it's pressed", () => {
    const told: boolean[] = [];
    followDown((isDown) => told.push(isDown));
    expect(told).toEqual([true]);
  });

  it("isn't followed any longer by what let go of it, even while it's told", () => {
    const heard: string[] = [];
    const stop = followPointers({
      moved: () => {
        heard.push("first");
        stop();
      },
      ended: () => {},
    });
    followPointers({ moved: () => heard.push("second"), ended: () => {} });

    onScreen("onPointerMove", {});
    onScreen("onPointerMove", {});

    expect(heard).toEqual(["first", "second", "second"]);
  });

  it("is over what it came down on, and then over what it moved to", () => {
    const [milk, garden] = [new PretendView(), new PretendView()];

    onScreen("onPointerDown", {}, milk);
    expect(elementUnder({ x: 0, y: 0 })).toBe(milk);

    onScreen("onPointerMove", {}, garden);
    expect(elementUnder({ x: 0, y: 0 })).toBe(garden);
  });

  it("neither presses nor scrolls while something it holds has taken it", () => {
    const giveBack = takeFinger();
    expect(iPad.holdsTouches).toBe(true);
    giveBack();
    expect(iPad.holdsTouches).toBe(false);
  });
});

describe("a tap on a page of the iPad", () => {
  const row = new PretendView();
  const page = new PretendView({}, [row]);
  const isLeft = (target: PretendView) =>
    leavesTaps.onStartShouldSetResponderCapture?.({ target } as never);

  it("presses nothing there while something else listens for it", () => {
    let isTaken = false;
    const stop = leaveTaps(asElement(page), () => isTaken);
    expect(isLeft(row)).toBe(false);

    isTaken = true;
    expect(isLeft(row)).toBe(true);
    expect(isLeft(new PretendView())).toBe(false);

    stop();
    expect(isLeft(row)).toBe(false);
  });
});

describe("two fingers on the iPad", () => {
  const touches = (...at: [number, number][]) =>
    Object.assign(new Event("touchmove"), {
      nativeEvent: { touches: at.map(([pageX, pageY]) => ({ pageX, pageY })) },
    });

  it("say where both are when either moves, and one by itself says nothing", () => {
    const stage = new PretendView();
    const moved = vi.fn();
    const stop = followTogether(asElement(stage), moved);

    stage.dispatchEvent(touches([10, 20]));
    expect(moved).not.toHaveBeenCalled();

    stage.dispatchEvent(touches([10, 20], [90, 120]));
    expect(moved).toHaveBeenCalledExactlyOnceWith([
      { clientX: 10, clientY: 20 },
      { clientX: 90, clientY: 120 },
    ]);

    stop();
    stage.dispatchEvent(touches([12, 20], [90, 120]));
    expect(moved).toHaveBeenCalledOnce();
  });
});
