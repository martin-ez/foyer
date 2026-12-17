import { describe, expect, it, vi } from "vitest";
import { followDevLink, handleDevLink } from "../src/shell/dev-links";

describe("followDevLink", () => {
  it("hands a development link's parameters to what handles it", () => {
    const handler = vi.fn();
    const stop = handleDevLink("add-strokes", handler);

    const followed = followDevLink("foyer://dev/add-strokes?fixture=circle-and-scribble");
    stop();

    expect(followed).toBe(true);
    expect(handler.mock.calls[0]?.[0].get("fixture")).toBe("circle-and-scribble");
  });

  it("hands a zoom's scale and the point to zoom on to what zooms the page", () => {
    const handler = vi.fn();
    const stop = handleDevLink("zoom", handler);

    const followed = followDevLink("foyer://dev/zoom?scale=4&x=300&y=420&animated=1");
    stop();

    const params: URLSearchParams = handler.mock.calls[0]?.[0];
    expect(followed).toBe(true);
    expect(["scale", "x", "y", "animated"].map((name) => params.get(name))).toEqual([
      "4",
      "300",
      "420",
      "1",
    ]);
  });

  it("hands how long to delay each stroke's hand-off to the Pencil's page", () => {
    const handler = vi.fn();
    const stop = handleDevLink("delay-handoff", handler);

    const followed = followDevLink("foyer://dev/delay-handoff?ms=1500");
    stop();

    expect(followed).toBe(true);
    expect(handler.mock.calls[0]?.[0].get("ms")).toBe("1500");
  });

  it("follows the link given as a path too", () => {
    const handler = vi.fn();
    const stop = handleDevLink("sign-in", handler);

    expect(followDevLink("/dev/sign-in?code=abc")).toBe(true);
    expect(followDevLink("dev/sign-in?code=def")).toBe(true);
    stop();

    expect(handler.mock.calls.map(([params]) => params.get("code"))).toEqual(["abc", "def"]);
  });

  it("keeps a link that comes first until something handles it", () => {
    expect(followDevLink("foyer://dev/sign-in?code=early")).toBe(true);
    const handler = vi.fn();

    const stop = handleDevLink("sign-in", handler);
    stop();

    expect(handler.mock.calls[0]?.[0].get("code")).toBe("early");
  });

  it("leaves every other link to the app's routes", () => {
    const handler = vi.fn();
    const stop = handleDevLink("add-strokes", handler);

    expect(followDevLink("foyer://signed-in?code=abc")).toBe(false);
    expect(followDevLink("/tasks")).toBe(false);
    expect(followDevLink("foyer://dev/unknown")).toBe(false);
    stop();

    expect(handler).not.toHaveBeenCalled();
  });

  it("hands a link to what handles it last, and to what handled it before once that stops", () => {
    const page = vi.fn();
    const stopPage = handleDevLink("pencil", page);
    const inFront = vi.fn();
    const stopInFront = handleDevLink("pencil", inFront);

    followDevLink("foyer://dev/pencil?tool=pen");
    stopInFront();
    followDevLink("foyer://dev/pencil?tool=eraser");
    stopPage();

    expect(inFront.mock.calls.map(([params]) => params.get("tool"))).toEqual(["pen"]);
    expect(page.mock.calls.map(([params]) => params.get("tool"))).toEqual(["eraser"]);
  });

  it("stops handing links over once handling stops", () => {
    const handler = vi.fn();
    handleDevLink("add-strokes", handler)();

    followDevLink("foyer://dev/add-strokes?fixture=dot");
    handleDevLink("add-strokes", () => {})();

    expect(handler).not.toHaveBeenCalled();
  });
});
