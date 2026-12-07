import {
  a4Portrait,
  dayLayout,
  monthLayout,
  monthPageSize,
  weekLayout,
  weekPageSize,
} from "@foyer/shared";
import { describe, it } from "vitest";
import { DeskDrawing } from "../src/page/desk-drawing";
import { notebookRuling } from "../src/page/notebook-ruling";
import { PageDrawing } from "../src/page/page-drawing";
import { fittedCamera, zoomCamera } from "../src/page/sheet-camera";
import { expectToMatchGoldenImage } from "./golden-image";

describe("PageDrawing", () => {
  it("draws a blank day page at its own size", async () => {
    const size = { width: Math.ceil(a4Portrait.width), height: Math.ceil(a4Portrait.height) };
    await expectToMatchGoldenImage("blank-day-page", <PageDrawing size={a4Portrait} />, size);
  });

  it("draws a day page's rule under its head, its hours' fainter rules and its left column's line", async () => {
    const size = { width: Math.ceil(a4Portrait.width), height: Math.ceil(a4Portrait.height) };
    const { ruling } = dayLayout("2026-11-17", a4Portrait);
    const drawing = <PageDrawing size={a4Portrait} ruling={ruling} />;
    await expectToMatchGoldenImage("day-page-timeline", drawing, size);
  });

  const whole = (page: { width: number; height: number }) => ({
    width: Math.ceil(page.width),
    height: Math.ceil(page.height),
  });

  it("draws a blank month page's days as sheets on the desk, with the days of other months shaded", async () => {
    const size = monthPageSize("2026-11");
    const { ruling } = monthLayout("2026-11", size);
    const drawing = <PageDrawing size={size} ruling={ruling} />;
    await expectToMatchGoldenImage("blank-month-page", drawing, whole(size));
  });

  it("draws a blank week page's columns as sheets on the desk, ruled as its days' pages, and its band's rules", async () => {
    const { ruling } = weekLayout("2026-11-16", weekPageSize);
    const drawing = <PageDrawing size={weekPageSize} ruling={ruling} />;
    await expectToMatchGoldenImage("blank-week-page", drawing, whole(weekPageSize));
  });

  it.each([
    ["dotted", "dots"],
    ["grid", "grid"],
    ["lined", "lines"],
  ] as const)("draws a %s notebook page's guides under its ink", async (name, guides) => {
    const drawing = <PageDrawing size={a4Portrait} ruling={notebookRuling(guides, a4Portrait)} />;
    await expectToMatchGoldenImage(`notebook-page-${name}`, drawing, whole(a4Portrait));
  });

  it("draws a notebook page open in its notebook with the shade along its right edge, where it's bound, under its guides", async () => {
    const ruling = notebookRuling("dots", a4Portrait);
    const drawing = <PageDrawing size={a4Portrait} ruling={ruling} bound={{ turned: 3 }} />;
    await expectToMatchGoldenImage("notebook-page-bound", drawing, whole(a4Portrait));
  });
});

describe("DeskDrawing", () => {
  const view = { width: 800, height: 600 };

  it("draws a blank day page fitted to the desk", async () => {
    const camera = fittedCamera(view, a4Portrait);
    const drawing = <DeskDrawing page={a4Portrait} camera={camera} />;
    await expectToMatchGoldenImage("blank-day-page-fitted", drawing, view);
  });

  it("draws a blank day page zoomed in on its top-left corner", async () => {
    const camera = zoomCamera(fittedCamera(view, a4Portrait), view, a4Portrait, 3, { x: 0, y: 0 });
    const drawing = <DeskDrawing page={a4Portrait} camera={camera} />;
    await expectToMatchGoldenImage("blank-day-page-zoomed", drawing, view);
  });

  it.each([
    [1, "one-turned"],
    [12, "many-turned"],
  ] as const)(
    "draws a notebook page fitted to the desk with the edges of the pages turned before it, %i of them, at most seven, at its left",
    async (turned, name) => {
      const camera = fittedCamera(view, a4Portrait);
      const ruling = notebookRuling("lines", a4Portrait);
      const drawing = (
        <DeskDrawing page={a4Portrait} ruling={ruling} bound={{ turned }} camera={camera} />
      );
      await expectToMatchGoldenImage(`notebook-page-fitted-${name}`, drawing, view);
    },
  );

  it("draws a week page fitted to the desk, each of its columns with its own shadow", async () => {
    const camera = fittedCamera(view, weekPageSize);
    const { ruling } = weekLayout("2026-11-16", weekPageSize);
    const drawing = <DeskDrawing page={weekPageSize} ruling={ruling} camera={camera} />;
    await expectToMatchGoldenImage("blank-week-page-fitted", drawing, view);
  });
});
