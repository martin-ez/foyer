import { describe, expect, it } from "vitest";
import { letGoPoints, pageZoom } from "../src/design/tokens";
import {
  closestWidth,
  doubleTapped,
  keptStep,
  restAfterZoom,
  spreadOf,
  stepBackFrom,
  stepOnFrom,
  stepSlop,
  widthAt,
} from "../src/page/zoom-steps";

const wide = { fitted: 400, across: 900, edge: 1100 };
const phone = { fitted: 350, edge: 390 };
const goesOn = letGoPoints.pull.goesOnAt;

describe("a page's width at each step", () => {
  it("is the width the screen gives each step", () => {
    expect(widthAt(wide, "fitted")).toBe(400);
    expect(widthAt(wide, "across")).toBe(900);
    expect(widthAt(wide, "edge")).toBe(1100);
  });

  it("is fitted across the width on a screen without that step", () => {
    expect(widthAt(phone, "across")).toBe(phone.fitted);
  });

  it("is never narrower edge to edge than at the step before", () => {
    expect(widthAt({ fitted: 400, across: 900, edge: 800 }, "edge")).toBe(900);
    expect(widthAt({ fitted: 400, edge: 300 }, "edge")).toBe(400);
  });

  it("goes up to the closest zoom times its width edge to edge", () => {
    expect(closestWidth(wide)).toBe(1100 * pageZoom.closest);
  });
});

describe("where a page comes to rest once the fingers let go", () => {
  it("settles at the next step once spread past its let-go point, or back where it was", () => {
    const point = 400 + goesOn * (900 - 400);

    expect(restAfterZoom(wide, "fitted", point + 1)).toEqual({ step: "across", width: null });
    expect(restAfterZoom(wide, "fitted", point - 1)).toEqual({ step: "fitted", width: null });
  });

  it("settles on from across the width to edge to edge the same way", () => {
    const point = 900 + goesOn * (1100 - 900);

    expect(restAfterZoom(wide, "across", point + 1)).toEqual({ step: "edge", width: null });
    expect(restAfterZoom(wide, "across", point - 1)).toEqual({ step: "across", width: null });
  });

  it("settles a step back once pinched past its let-go point", () => {
    expect(restAfterZoom(wide, "across", 900 - goesOn * 500 - 1).step).toBe("fitted");
    expect(restAfterZoom(wide, "across", 900 - goesOn * 500 + 1).step).toBe("across");
    expect(restAfterZoom(wide, "edge", 1100 - goesOn * 200 - 1).step).toBe("across");
    expect(restAfterZoom(wide, "edge", 1100 - goesOn * 200 + 1).step).toBe("edge");
  });

  it("goes on more than one step in one spread", () => {
    expect(restAfterZoom(wide, "fitted", 1000).step).toBe("edge");
    expect(restAfterZoom(wide, "edge", 600).step).toBe("fitted");
  });

  it("stays where the fingers leave it beyond edge to edge", () => {
    expect(restAfterZoom(wide, "edge", 1500)).toEqual({ step: "edge", width: 1500 });
    expect(restAfterZoom(wide, "fitted", 2000)).toEqual({ step: "edge", width: 2000 });
  });

  it("goes on to the next step when flicked, however little it spread", () => {
    const flick = letGoPoints.pull.flick;

    expect(restAfterZoom(wide, "fitted", 420, flick)).toEqual({ step: "across", width: null });
    expect(restAfterZoom(wide, "across", 890, -flick)).toEqual({ step: "fitted", width: null });
    expect(restAfterZoom(wide, "fitted", 420, flick / 2)).toEqual({ step: "fitted", width: null });
  });

  it("settles edge to edge when let go within a tenth of it, closer than it", () => {
    const near = 1100 * (1 + pageZoom.settlesWithin);

    expect(restAfterZoom(wide, "edge", near - 1)).toEqual({ step: "edge", width: null });
    expect(restAfterZoom(wide, "edge", near + 1)).toEqual({ step: "edge", width: near + 1 });
  });

  it("goes by where its speed brings it to rest, closer than edge to edge", () => {
    expect(restAfterZoom(wide, "edge", 1150, 1)).toEqual({ step: "edge", width: 1150 });
    expect(restAfterZoom(wide, "edge", 1500, -5)).toEqual({ step: "edge", width: null });
  });

  it("counts a page within the slop of edge to edge as edge to edge", () => {
    expect(restAfterZoom(wide, "edge", 1100 + stepSlop)).toEqual({ step: "edge", width: null });
  });

  it("goes no smaller than fitted", () => {
    expect(restAfterZoom(wide, "across", 100)).toEqual({ step: "fitted", width: null });
  });

  it("goes straight from fitted to edge to edge on a screen without across", () => {
    const point = 350 + goesOn * (390 - 350);

    expect(restAfterZoom(phone, "fitted", point + 1)).toEqual({ step: "edge", width: null });
    expect(restAfterZoom(phone, "fitted", point - 1)).toEqual({ step: "fitted", width: null });
    expect(restAfterZoom(phone, "edge", 390 - goesOn * 40 - 1).step).toBe("fitted");
  });
});

describe("where a page goes a step closer", () => {
  it("goes to the next wider step", () => {
    expect(stepOnFrom(wide, 400)).toBe("across");
    expect(stepOnFrom(wide, 600)).toBe("across");
    expect(stepOnFrom(wide, 900)).toBe("edge");
    expect(stepOnFrom(phone, 350)).toBe("edge");
  });

  it("stays edge to edge from there or closer", () => {
    expect(stepOnFrom(wide, 1100)).toBe("edge");
    expect(stepOnFrom(wide, 2000)).toBe("edge");
  });
});

describe("how far a page has spread between its steps", () => {
  it("spreads to across the width, and then on to edge to edge", () => {
    expect(spreadOf(wide, 400)).toEqual({ toAcross: 0, toEdge: 0 });
    expect(spreadOf(wide, 650)).toEqual({ toAcross: 0.5, toEdge: 0 });
    expect(spreadOf(wide, 900)).toEqual({ toAcross: 1, toEdge: 0 });
    expect(spreadOf(wide, 1000)).toEqual({ toAcross: 1, toEdge: 0.5 });
    expect(spreadOf(wide, 1100)).toEqual({ toAcross: 1, toEdge: 1 });
  });

  it("goes no further than fitted and edge to edge", () => {
    expect(spreadOf(wide, 100)).toEqual({ toAcross: 0, toEdge: 0 });
    expect(spreadOf(wide, 3000)).toEqual({ toAcross: 1, toEdge: 1 });
  });

  it("spreads straight to edge to edge on a screen without across", () => {
    expect(spreadOf(phone, 350)).toEqual({ toAcross: 1, toEdge: 0 });
    expect(spreadOf(phone, 370)).toEqual({ toAcross: 1, toEdge: 0.5 });
  });

  it("has spread all the way once wider, where the next step is no wider", () => {
    const flat = { fitted: 400, across: 900, edge: 900 };

    expect(spreadOf(flat, 900).toEdge).toBe(0);
    expect(spreadOf(flat, 901).toEdge).toBe(1);
  });
});

describe("a finger's double tap", () => {
  it("takes a page edge to edge from a step before it", () => {
    expect(doubleTapped(wide, 400, "fitted")).toBe("edge");
    expect(doubleTapped(wide, 900, "across")).toBe("edge");
    expect(doubleTapped(wide, 700, "fitted")).toBe("edge");
  });

  it("takes a page edge to edge, or closer, back to the step it lay at before", () => {
    expect(doubleTapped(wide, 1100, "across")).toBe("across");
    expect(doubleTapped(wide, 1100, "fitted")).toBe("fitted");
    expect(doubleTapped(wide, 2500, "fitted")).toBe("fitted");
  });

  it("takes it back across the width, or fitted without across, when it was edge to edge before", () => {
    expect(doubleTapped(wide, 1100, "edge")).toBe("across");
    expect(doubleTapped(phone, 390, "edge")).toBe("fitted");
    expect(doubleTapped(phone, 390, "across")).toBe("fitted");
  });
});

describe("stepping a page back", () => {
  it("takes a page closer than edge to edge back to edge to edge", () => {
    expect(stepBackFrom(wide, 2500)).toBe("edge");
    expect(stepBackFrom(phone, 800)).toBe("edge");
  });

  it("takes a page back to the step before the one it lies at", () => {
    expect(stepBackFrom(wide, 1100)).toBe("across");
    expect(stepBackFrom(wide, 900)).toBe("fitted");
    expect(stepBackFrom(phone, 390)).toBe("fitted");
  });

  it("takes a page between two steps back to the narrower one", () => {
    expect(stepBackFrom(wide, 1000)).toBe("across");
    expect(stepBackFrom(wide, 600)).toBe("fitted");
  });

  it("counts a page within the slop of a step as at that step", () => {
    expect(stepBackFrom(wide, 1100 + stepSlop / 2)).toBe("across");
    expect(stepBackFrom(wide, 900 + stepSlop / 2)).toBe("fitted");
  });

  it("leaves a fitted page fitted", () => {
    expect(stepBackFrom(wide, 400)).toBe("fitted");
  });
});

describe("the step a page opens at", () => {
  it("is the step the device kept", () => {
    expect(keptStep("fitted")).toBe("fitted");
    expect(keptStep("across")).toBe("across");
    expect(keptStep("edge")).toBe("edge");
  });

  it("is fitted when the device kept nothing it knows", () => {
    expect(keptStep(null)).toBe("fitted");
    expect(keptStep("closer")).toBe("fitted");
  });
});
