import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { encodeSamples, type StrokeSamples, strokeFixtureOf } from "@foyer/shared";
import { Input, StrokeSchema, Tool } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { expect, type Page, test } from "@playwright/test";
import { dayPage, openDayInWeek, openWeek } from "./calendar-pages";
import { inkColour, inkDevice, inkPixels, line } from "./ink";
import { openCard } from "./moving";
import { describeWeekInBrowser } from "./pages";
import { saveScreenshot } from "./screenshot";
import { signIn } from "./sign-in";
import { saved, upToDate } from "./sync-status";
import { bundleBuildTimeout } from "./tasks";

test.beforeEach(async ({ page }) => {
  test.setTimeout(bundleBuildTimeout + 90_000);
  await signIn(page);
  await upToDate(page);
  await openCard(page, "Calendar");
});

test("shows each day's ink in its column of the week, and puts a stroke written wholly within a column on its day", async ({
  page,
}, testInfo) => {
  const weeks = testInfo.project.name === "ipad" ? 44 : 45;
  const wednesday = await dayIdOf(page, weeks, 2);
  const iPad = await inkDevice(page);
  await iPad.makeCalendarPage(wednesday);
  await iPad.addStrokes(wednesday, [
    { samples: line({ x: 40, y: 300 }, { x: 500, y: 300 }), tool: Tool.MONOLINE, size: 12 },
  ]);

  await openWeek(page, weeks);
  const week = page.getByLabel(await describeWeekInBrowser(page, weeks), { exact: true });
  await expect.poll(() => inkPixels(page, week)).toBeGreaterThan(20);

  const fixture: unknown = strokeFixtureOf([
    stroke(line({ x: 870, y: 300 }, { x: 1080, y: 420 }), 0),
    stroke(line({ x: 300, y: 600 }, { x: 700, y: 600 }), 1_000),
  ]);
  const added = await page.evaluate((json) => window.foyerTest?.addStrokes?.(json), fixture);
  const [onThursday, onWeek] = added ?? [];
  await expect
    .poll(async () => (await sceneOn(page))?.strokes.map(({ id }) => id))
    .toEqual([onWeek]);
  await saved(page);
  await saveScreenshot(page, testInfo, "week-days-ink");

  await page.reload();
  await upToDate(page);
  const thursday = await openDayInWeek(page, weeks, 3);
  await expect(dayPage(page, thursday)).toBeVisible();
  await expect
    .poll(async () => (await sceneOn(page))?.strokes)
    .toEqual([
      expect.objectContaining({
        id: onThursday,
        bounds: { x: 30, y: 300, width: 210, height: 120 },
      }),
    ]);
});

function sceneOn(page: Page) {
  return page.evaluate(() => window.foyerTest?.scene?.());
}

function stroke(samples: StrokeSamples, after: number) {
  return create(StrokeSchema, {
    drawnAt: timestampFromMs(Date.UTC(2026, 11, 8, 10) + after),
    input: Input.PENCIL,
    tool: Tool.MONOLINE,
    colour: inkColour,
    size: 12,
    samples: encodeSamples(samples),
  });
}

/** The id of a weekday's page of the week `weeks` weeks from this one, counted from Monday as 0,
 *  by the browser's clock and time zone. */
function dayIdOf(page: Page, weeks: number, weekday: number): Promise<string> {
  return page.evaluate(
    ([ahead, day]) => {
      const now = new Date();
      const monday = now.getDate() - ((now.getDay() + 6) % 7);
      const date = new Date(now.getFullYear(), now.getMonth(), monday + 7 * ahead + day);
      const pad = (value: number) => String(value).padStart(2, "0");
      return `day:${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    },
    [weeks, weekday] as const,
  );
}
