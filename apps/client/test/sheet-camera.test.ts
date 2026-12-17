import { a4Portrait, weekPageSize } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import {
  atTop,
  type Camera,
  centredOn,
  deskAtPageEdge,
  deskMargin,
  edgesShowing,
  fitsAcross,
  fittedCamera,
  largerThanDesk,
  largestScale,
  openingCamera,
  openingScale,
  type Point,
  panCamera,
  partShown,
  pointOnPage,
  resizeCamera,
  roomBeside,
  roomForPen,
  shownPart,
  snapshotMove,
  spreadCamera,
  zoomCamera,
  zoomFreely,
  zoomLimits,
  zoomSpread,
} from "../src/page/sheet-camera";

const page = { width: 600, height: 800 };
const view = { width: 1000, height: 848 };
const fit = (848 - deskMargin * 2) / 800;

describe("fitting a page to the desk", () => {
  it("shows the whole page as large as fits inside the margin, in the middle", () => {
    expect(fittedCamera(view, page)).toEqual({
      x: (1000 - 600 * fit) / 2,
      y: deskMargin,
      scale: fit,
    });
  });

  it("fits a wide page by its width", () => {
    const camera = fittedCamera({ width: 1000, height: 1000 }, weekPageSize);

    expect(weekPageSize.width * camera.scale).toBeCloseTo(1000 - deskMargin * 2);
    expect(camera.x).toBeCloseTo(deskMargin);
  });

  it("shows nothing on a desk with no room", () => {
    expect(fittedCamera({ width: 0, height: 0 }, a4Portrait).scale).toBe(0);
  });

  it("shows the whole page and the margin around it at the fitted zoom, from its middle", () => {
    const desk = { width: 1000, height: 648 };
    const fitted = zoomLimits(desk, page).smallest;
    const shown = partShown(desk, fitted, { x: page.width / 2, y: page.height / 2 });

    expect(fitted).toBeCloseTo(0.75);
    expect(shown.y).toBeCloseTo(-deskMargin / fitted);
    expect(shown.y + shown.height).toBeCloseTo(page.height + deskMargin / fitted);
    expect(shown.x).toBeLessThan(0);
    expect(shown.x + shown.width).toBeGreaterThan(page.width);
  });
});

describe("opening a page by its width", () => {
  const wide = { width: 1000, height: 500 };

  it("makes the page as wide as the desk inside its margin, with its top showing", () => {
    const camera = openingCamera(wide, page, "width");

    expect(page.width * camera.scale).toBeCloseTo(1000 - deskMargin * 2);
    expect(camera).toMatchObject({ x: deskMargin, y: deskMargin });
  });

  it("opens the whole page when asked to fit the page", () => {
    expect(openingCamera(wide, page, "page")).toEqual(fittedCamera(wide, page));
  });

  it("never opens a page smaller than it fits whole, or larger than it can zoom", () => {
    const tall = { width: 400, height: 2000 };
    const narrow = { width: 10, height: 2000 };

    expect(openingScale(tall, weekPageSize, "width")).toBe(zoomLimits(tall, weekPageSize).smallest);
    expect(openingScale({ width: 100000, height: 500 }, page, "width")).toBe(largestScale);
    expect(openingScale(narrow, page, "width")).toBe(0);
  });
});

describe("opening a page on a desk with a margin of its own", () => {
  it("fits the page to the desk's edges where it has no margin, as edge to edge", () => {
    const edge = { width: 1000, height: 500, margin: 0 };

    expect(openingCamera(edge, page, "width")).toEqual({ x: 0, y: 0, scale: 1000 / 600 });
    expect(zoomLimits(edge, page).smallest).toBeCloseTo(500 / 800);
  });

  it("keeps the room beside the page's left edge whatever the margin", () => {
    const edge = { width: 400, height: 848, aside: 64, margin: 0 };

    expect(openingCamera(edge, page, "height")).toEqual({ x: 64, y: 0, scale: 848 / 800 });
  });

  it("can move the page sideways once it's wider than the desk's edges", () => {
    const edge = { width: 600, height: 900, margin: 0 };

    expect(fitsAcross(edge, page, 1)).toBe(true);
    expect(fitsAcross(edge, page, 1.01)).toBe(false);
  });
});

describe("opening a part of a page across the desk", () => {
  const column = { width: 400, height: 500, aside: 64, across: 168 };

  it("fits the part from the page's left edge to the desk's right edge, with the rest off it", () => {
    const camera = openingCamera(column, page, "width");

    expect(camera).toEqual({ x: 64, y: deskMargin, scale: 2 });
  });

  it("leaves a page fitted by its height as it would be without it", () => {
    expect(openingScale(column, page, "height")).toBe(
      openingScale({ ...column, across: 0 }, page, "height"),
    );
  });
});

describe("opening a page by its height, with room beside it", () => {
  const phone = { width: 400, height: 848, aside: 64 };

  it("makes the page as tall as the desk inside its margin, with the room at its left", () => {
    expect(openingCamera(phone, page, "height")).toEqual({ x: 64, y: deskMargin, scale: 1 });
  });

  it("opens the page at least as wide as the desk, with its top showing, on a low desk", () => {
    const low = { width: 1000, height: 400, aside: 64 };
    const camera = openingCamera(low, page, "height");

    expect(page.width * camera.scale).toBeCloseTo(1000 - 64 - deskMargin);
    expect(camera).toMatchObject({ x: 64, y: deskMargin });
  });

  it("keeps the room at the page's left as it moves, and lets its right edge in", () => {
    const camera = openingCamera(phone, page, "height");

    expect(panCamera(camera, phone, page, { x: 200, y: 0 }).x).toBe(64);
    expect(panCamera(camera, phone, page, { x: -1000, y: 0 }).x).toBe(400 - deskMargin - 600);
  });

  it("fits a whole page in the room beside it", () => {
    const camera = fittedCamera({ width: 1000, height: 848, aside: 200 }, page);

    expect(camera).toEqual({
      x: 200 + (1000 - 200 - deskMargin - 600) / 2,
      y: deskMargin,
      scale: 1,
    });
  });
});

describe("opening a part of a page down the desk, from a point across it", () => {
  const phone = { width: 400, height: 548, aside: 64, down: 250, from: 300 };

  it("makes the part from the page's top as tall as the desk inside its margin", () => {
    expect(openingScale(phone, page, "height")).toBe((548 - deskMargin * 2) / 250);
  });

  it("opens with the point across the page at the room's edge", () => {
    const camera = openingCamera(phone, page, "height");

    expect(pointOnPage(camera, { x: 64, y: deskMargin })).toEqual({ x: 300, y: 0 });
  });

  it("opens as far along as the page goes, keeping its right edge in", () => {
    const camera = openingCamera({ ...phone, from: 580 }, page, "height");

    expect(camera.x + page.width * camera.scale).toBeCloseTo(400 - deskMargin);
  });

  it("opens a page fitted by its width at the point across it too", () => {
    const column = { width: 400, height: 500, aside: 64, across: 168, from: 200 };

    expect(openingCamera(column, page, "width")).toEqual({ x: 64 - 400, y: deskMargin, scale: 2 });
  });
});

describe("the room beside the page", () => {
  const phone = { width: 400, height: 848, aside: 64 };

  it("lies at the page's left edge while the page lies beside it", () => {
    expect(roomBeside(openingCamera(phone, page, "height"), phone)).toEqual({ width: 64, at: 0 });
  });

  it("lies over the page once the page moves left under it", () => {
    const moved = panCamera(openingCamera(phone, page, "height"), phone, page, { x: -100, y: 0 });

    expect(roomBeside(moved, phone)).toEqual({ width: 64, at: 100 });
  });

  it("is at least the desk's margin wide", () => {
    expect(roomBeside({ x: deskMargin, y: 0, scale: 1 }, view).width).toBe(deskMargin);
  });
});

describe("the page's top", () => {
  const phone = { width: 400, height: 848, aside: 64 };

  it("shows on a zoomed page held at its top, and not once it's moved up", () => {
    const opening = openingCamera(phone, page, "height");
    const camera = zoomCamera(opening, phone, page, 2, { x: 200, y: deskMargin });

    expect(atTop(camera, phone, page)).toBe(true);
    expect(atTop(panCamera(camera, phone, page, { x: 0, y: -100 }), phone, page)).toBe(false);
  });

  it("shows on a page that fits the desk", () => {
    expect(atTop(fittedCamera(view, page), view, page)).toBe(true);
  });
});

describe("the part of the page shown", () => {
  it("is the view's size divided by the zoom, around the point in its middle", () => {
    expect(partShown({ width: 800, height: 600 }, 4, { x: 300, y: 420 })).toEqual({
      x: 200,
      y: 345,
      width: 200,
      height: 150,
    });
  });
});

describe("zooming", () => {
  it("zooms from fitting the desk to four times the page's size", () => {
    expect(zoomLimits(view, page)).toEqual({ smallest: fit, largest: largestScale });
  });

  it("keeps the point under the fingers over the same point of the page", () => {
    const camera = fittedCamera(view, page);
    const focus = { x: 400, y: 300 };
    const onPage = (c: typeof camera) => ({
      x: (focus.x - c.x) / c.scale,
      y: (focus.y - c.y) / c.scale,
    });

    const zoomed = zoomCamera(camera, view, page, 2, focus);

    expect(zoomed.scale).toBeCloseTo(fit * 2);
    expect(onPage(zoomed).x).toBeCloseTo(onPage(camera).x);
    expect(onPage(zoomed).y).toBeCloseTo(onPage(camera).y);
  });

  it("moves the page with the fingers while pinching", () => {
    const camera = zoomCamera(fittedCamera(view, page), view, page, 2, { x: 500, y: 424 });

    const pinched = zoomCamera(camera, view, page, 1, { x: 500, y: 424 }, { x: -30, y: 20 });

    expect(pinched).toEqual({ x: camera.x - 30, y: camera.y + 20, scale: camera.scale });
  });

  it("stops at the limits", () => {
    const camera = fittedCamera(view, page);
    const middle = { x: 500, y: 424 };

    expect(zoomCamera(camera, view, page, 100, middle).scale).toBe(largestScale);
    expect(zoomCamera(camera, view, page, 0.01, middle)).toEqual(camera);
  });
});

describe("zooming a page between papers", () => {
  const camera: Camera = { x: 100, y: 50, scale: 0.5 };

  it("keeps the point under the fingers over the same point of the page, and moves with them", () => {
    const focus = { x: 400, y: 300 };
    const zoomed = zoomFreely(camera, 0.8, focus, { x: 10, y: -5 }, 0.2, 1);

    expect(zoomed.scale).toBeCloseTo(0.4);
    expect((focus.x + 10 - zoomed.x) / zoomed.scale).toBeCloseTo(
      (focus.x - camera.x) / camera.scale,
    );
    expect((focus.y - 5 - zoomed.y) / zoomed.scale).toBeCloseTo(
      (focus.y - camera.y) / camera.scale,
    );
  });

  it("stops at the scales given, wherever that leaves the page on the desk", () => {
    expect(zoomFreely(camera, 0.1, { x: 0, y: 0 }, { x: 0, y: 0 }, 0.25, 1).scale).toBe(0.25);
    expect(zoomFreely(camera, 10, { x: 0, y: 0 }, { x: 0, y: 0 }, 0.25, 1).scale).toBe(1);
  });
});

describe("zooming a page in steps", () => {
  const widths = { smallest: 400, largest: 2700 };
  const desk = (width: number) => ({ width: width + deskMargin * 2, height: 848 });
  const fitted = fittedCamera(desk(widths.smallest), page);
  const middle = { x: 232, y: 424 };

  it("fits it to its place at its smallest", () => {
    expect(spreadCamera(fitted, desk(widths.smallest), page, widths.smallest, widths)).toEqual(
      fitted,
    );
  });

  it("lays it where its layout says while it's between steps, whatever the desk's width", () => {
    const camera = spreadCamera(fitted, desk(widths.smallest), page, 600, { ...widths, left: 30 });

    expect(camera).toMatchObject({ x: 30, scale: 600 / page.width });
  });

  it("keeps it within the desk's margins where its layout doesn't say", () => {
    const camera = spreadCamera({ ...fitted, x: 5000 }, desk(900), page, 1200, widths);

    expect(camera).toMatchObject({ x: deskMargin, scale: 1200 / page.width });
  });

  it("keeps the margin the desk has as the page goes edge to edge, and stops a page larger than the desk with some desk at its edge", () => {
    const edge = { width: 900, height: 848, margin: 0 };

    expect(spreadCamera(fitted, edge, page, 900, widths).x).toBe(0);
    expect(spreadCamera({ ...fitted, x: 5000 }, edge, page, 1200, widths).x).toBe(deskAtPageEdge);
    expect(spreadCamera({ ...fitted, x: -5000 }, edge, page, 1200, widths).x).toBe(
      900 - deskAtPageEdge - 1200,
    );
  });

  it("keeps the room beside its left edge that the desk keeps there", () => {
    const aside = deskMargin + 20;
    const roomy = { width: 900 + aside * 2, height: 848, aside };

    const camera = spreadCamera({ ...fitted, x: 5000 }, roomy, page, 1200, widths);

    expect(camera.x).toBe(aside);
  });

  it("grows the page with the fingers, keeping the point under them at the same height", () => {
    const onPage = (c: Camera) => (middle.y - c.y) / c.scale;

    const { camera, width } = zoomSpread(
      fitted,
      desk(widths.smallest),
      page,
      1.8,
      middle,
      { x: 0, y: 0 },
      widths,
    );

    expect(width).toBeCloseTo(720);
    expect(camera.scale).toBeCloseTo(720 / page.width);
    expect(onPage(camera)).toBeCloseTo(onPage(fitted));
  });

  it("moves the page up and down with the fingers, keeping it where its layout says", () => {
    const laid = { ...widths, left: deskMargin };
    const still = zoomSpread(
      fitted,
      desk(widths.smallest),
      page,
      1.8,
      middle,
      { x: 0, y: 0 },
      laid,
    );

    const moved = zoomSpread(
      fitted,
      desk(widths.smallest),
      page,
      1.8,
      middle,
      { x: 40, y: 5 },
      laid,
    );

    expect(moved.camera.y).toBeCloseTo(still.camera.y + 5);
    expect(moved.camera.x).toBe(deskMargin);
    expect(moved.width).toBe(still.width);
  });

  it("goes no narrower than its smallest", () => {
    const pinched = zoomSpread(
      fitted,
      desk(widths.smallest),
      page,
      0.5,
      middle,
      { x: 0, y: 0 },
      widths,
    );

    expect(pinched.width).toBe(widths.smallest);
    expect(pinched.camera).toEqual(fitted);
  });

  it("goes no wider than its largest, zooming around the fingers within the desk", () => {
    const wide = desk(900);
    const across = spreadCamera(fitted, wide, page, 900, widths);
    const within = zoomSpread(across, wide, page, 1.5, middle, { x: 0, y: 0 }, widths);
    const largest = zoomSpread(across, wide, page, 100, middle, { x: 0, y: 0 }, widths);

    expect(within.width).toBeCloseTo(1350);
    expect(within.camera.x).toBeLessThan(deskMargin);
    expect(largest.width).toBe(widths.largest);
  });
});

describe("moving the page", () => {
  it("moves a zoomed page", () => {
    const camera = zoomCamera(fittedCamera(view, page), view, page, 2, { x: 500, y: 424 });

    expect(panCamera(camera, view, page, { x: 10, y: -10 })).toEqual({
      ...camera,
      x: camera.x + 10,
      y: camera.y - 10,
    });
  });

  it("leaves at most a margin of desk at any edge", () => {
    const camera = zoomCamera(fittedCamera(view, page), view, page, 2, { x: 500, y: 424 });

    const pushed = panCamera(camera, view, page, { x: 5000, y: 5000 });
    const pulled = panCamera(camera, view, page, { x: -5000, y: -5000 });

    expect(pushed).toMatchObject({ x: deskMargin, y: deskMargin });
    expect(pulled.x + page.width * pulled.scale).toBeCloseTo(view.width - deskMargin);
    expect(pulled.y + page.height * pulled.scale).toBeCloseTo(view.height - deskMargin);
  });

  it("keeps a page that fits the desk in the middle", () => {
    const camera = fittedCamera(view, page);

    expect(panCamera(camera, view, page, { x: 50, y: 50 })).toEqual(camera);
  });
});

describe("a page larger than the screen", () => {
  const edge = { width: 900, height: 700, margin: 0 };
  const closer = { x: 0, y: 0, scale: 2 };

  it("stops with some desk showing at every edge it's moved to", () => {
    const pushed = panCamera(closer, edge, page, { x: 5000, y: 5000 });
    const pulled = panCamera(closer, edge, page, { x: -5000, y: -5000 });

    expect(pushed).toMatchObject({ x: deskAtPageEdge, y: deskAtPageEdge });
    expect(pulled.x + page.width * 2).toBe(900 - deskAtPageEdge);
    expect(pulled.y + page.height * 2).toBe(700 - deskAtPageEdge);
  });

  it("stops its top with some desk showing below what covers the desk's top, and only its top", () => {
    const covered = { ...edge, covered: 28 };

    const pushed = panCamera(closer, covered, page, { x: 5000, y: 5000 });
    const pulled = panCamera(closer, covered, page, { x: -5000, y: -5000 });

    expect(pushed).toMatchObject({ x: deskAtPageEdge, y: 28 + deskAtPageEdge });
    expect(pulled.x + page.width * 2).toBe(900 - deskAtPageEdge);
    expect(pulled.y + page.height * 2).toBe(700 - deskAtPageEdge);
    expect(atTop(pushed, covered, page)).toBe(true);
  });

  it("says which of its sides show, where it can't move to show more of them", () => {
    const left = panCamera(closer, edge, page, { x: 5000, y: 0 });
    const right = panCamera(closer, edge, page, { x: -5000, y: 0 });

    expect(edgesShowing(left, edge, page)).toEqual({ left: true, right: false });
    expect(edgesShowing(right, edge, page)).toEqual({ left: false, right: true });
    expect(edgesShowing({ ...closer, x: -100 }, edge, page)).toEqual({ left: false, right: false });
    expect(edgesShowing(fittedCamera(edge, page), edge, page)).toEqual({ left: true, right: true });
  });

  it("is larger than the desk once it's wider or taller than it", () => {
    expect(largerThanDesk(closer, edge, page)).toBe(true);
    expect(largerThanDesk({ x: 0, y: 0, scale: 700 / 800 }, edge, page)).toBe(false);
    expect(largerThanDesk({ x: 0, y: 0, scale: 1.5 }, edge, page)).toBe(true);
  });

  it("shows the part of it the desk covers, in its points", () => {
    expect(shownPart({ x: -200, y: -100, scale: 2 }, edge)).toEqual({
      x: 100,
      y: 50,
      width: 450,
      height: 350,
    });
  });

  it("moves to lay a point of it in the middle of the desk, as far as it goes", () => {
    expect(centredOn(closer, edge, page, { x: 300, y: 400 })).toEqual({
      x: 450 - 600,
      y: 350 - 800,
      scale: 2,
    });
    expect(centredOn(closer, edge, page, { x: 0, y: 0 })).toMatchObject({
      x: deskAtPageEdge,
      y: deskAtPageEdge,
    });
  });
});

describe("making room for the Pencil", () => {
  const desk = { width: 900, height: 600 };

  it("moves the page a third of the desk away from an edge the Pencil lifted near", () => {
    expect(roomForPen(desk, { x: 850, y: 300 })).toEqual({ x: -300, y: 0 });
    expect(roomForPen(desk, { x: 50, y: 300 })).toEqual({ x: 300, y: 0 });
    expect(roomForPen(desk, { x: 450, y: 580 })).toEqual({ x: 0, y: -200 });
    expect(roomForPen(desk, { x: 880, y: 10 })).toEqual({ x: -300, y: 200 });
  });

  it("leaves the page where it is when the Pencil lifted away from the edges", () => {
    expect(roomForPen(desk, { x: 450, y: 300 })).toEqual({ x: 0, y: 0 });
    expect(roomForPen(desk, { x: 800, y: 500 })).toEqual({ x: 0, y: 0 });
  });
});

describe("resizing the desk", () => {
  it("keeps a fitted page fitted", () => {
    const larger = { width: 1400, height: 1048 };

    expect(resizeCamera(fittedCamera(view, page), view, larger, page)).toEqual(
      fittedCamera(larger, page),
    );
  });

  it("keeps a zoomed page's zoom", () => {
    const camera = zoomCamera(fittedCamera(view, page), view, page, 2, { x: 500, y: 424 });

    expect(resizeCamera(camera, view, { width: 900, height: 848 }, page).scale).toBe(camera.scale);
  });

  it("keeps a page opened by its width as wide as the new desk", () => {
    const larger = { width: 1400, height: 848 };
    const opened = openingCamera(view, page, "width");

    expect(resizeCamera(opened, view, larger, page, "width")).toEqual(
      openingCamera(larger, page, "width"),
    );
  });

  it("fits a page shown on a desk that had no room yet", () => {
    const camera = fittedCamera({ width: 0, height: 0 }, page);

    expect(resizeCamera(camera, { width: 0, height: 0 }, view, page)).toEqual(
      fittedCamera(view, page),
    );
  });
});

describe("pointing at the page", () => {
  it("finds the point of the page under a point on the screen", () => {
    const camera = { x: 100, y: 24, scale: 2 };

    expect(pointOnPage(camera, { x: 100, y: 24 })).toEqual({ x: 0, y: 0 });
    expect(pointOnPage(camera, { x: 300, y: 224 })).toEqual({ x: 100, y: 100 });
  });

  it("follows the page as it's zoomed, so the point under the focus stays the same", () => {
    const camera = fittedCamera(view, page);
    const focus = { x: 400, y: 300 };

    const zoomed = zoomCamera(camera, view, page, 2, focus);

    expect(pointOnPage(zoomed, focus).x).toBeCloseTo(pointOnPage(camera, focus).x);
    expect(pointOnPage(zoomed, focus).y).toBeCloseTo(pointOnPage(camera, focus).y);
  });
});

describe("moving a snapshot of the desk", () => {
  const onScreen = (camera: Camera, at: Point) => ({
    x: camera.x + at.x * camera.scale,
    y: camera.y + at.y * camera.scale,
  });

  it("puts each point of a snapshot where the page now shows it", () => {
    const taken = { x: 40, y: 24, scale: 0.5 };
    const now = { x: -300, y: -120, scale: 2 };
    const move = snapshotMove(taken, now);

    for (const at of [
      { x: 0, y: 0 },
      { x: 100, y: 250 },
      { x: page.width, y: page.height },
    ]) {
      const inSnapshot = onScreen(taken, at);
      expect(onScreen(move, inSnapshot).x).toBeCloseTo(onScreen(now, at).x);
      expect(onScreen(move, inSnapshot).y).toBeCloseTo(onScreen(now, at).y);
    }
  });

  it("leaves a snapshot where it is while the page hasn't moved", () => {
    const camera = { x: 40, y: 24, scale: 0.5 };

    expect(snapshotMove(camera, camera)).toEqual({ x: 0, y: 0, scale: 1 });
  });
});

describe("whether a page can move sideways", () => {
  const view = { width: 600 + deskMargin * 2, height: 900 };

  it("can't when it's no wider than the room across the desk", () => {
    expect(fitsAcross(view, page, 1)).toBe(true);
    expect(fitsAcross(view, page, 0.5)).toBe(true);
  });

  it("can once it's zoomed wider than that room", () => {
    expect(fitsAcross(view, page, 1.1)).toBe(false);
  });

  it("counts the room left beside the page for what's printed there", () => {
    expect(fitsAcross({ ...view, aside: deskMargin * 3 }, page, 1)).toBe(false);
  });
});
