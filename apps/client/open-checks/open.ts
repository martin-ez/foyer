import { expect, type Page } from "@playwright/test";
import { captureButton, captureField, sendButton } from "../web-checks/capture";
import type { AppToOpen } from "./measure";

/** Today's app, open once the capture could add a typed task and CanvasKit has loaded. It opens
 *  the capture and types a task's title as soon as it can. */
export const todaysApp: AppToOpen = {
  name: "today's app",
  address: "/",
  watch: watchMilestones,
  untilOpen: async (page) => {
    await captureButton(page, false).click({ timeout: 120_000 });
    await captureField(page).fill("Water the plants");
    await expect(sendButton(page)).toBeEnabled({ timeout: 120_000 });
    await page.waitForFunction(reached, null, { timeout: 120_000 });
    const { capture, canAdd, canvasKit } = await page.evaluate(milestones);
    return { "Capture shows": capture, "can add a task": canAdd, "CanvasKit loaded": canvasKit };
  },
};

/** Waits until the open page's service worker has kept the app's files and answers the page. */
export async function filesKept(page: Page) {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
    timeout: 300_000,
  });
}

function watchMilestones() {
  const marks: Record<string, number> = {};
  Object.defineProperty(window, "foyerOpenMarks", { value: marks });
  const look = () => {
    const now = Math.round(performance.now());
    if (!("capture" in marks) && document.querySelector('[role="button"][aria-label="Capture"]')) {
      marks.capture = now;
    }
    const add = document.querySelector(
      '[role="dialog"][aria-label="Capture"] [role="button"][aria-label="Add"]',
    );
    if (add && add.getAttribute("aria-disabled") !== "true") {
      marks.canAdd = now;
      return;
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

function reached() {
  const marks = Reflect.get(window, "foyerOpenMarks") as Record<string, number>;
  return "canAdd" in marks && performance.getEntriesByName("CanvasKit loaded").length > 0;
}

function milestones() {
  const marks = Reflect.get(window, "foyerOpenMarks") as { capture: number; canAdd: number };
  const canvasKit = performance.getEntriesByName("CanvasKit loaded")[0] as PerformanceMark;
  return { ...marks, canvasKit: Math.round(canvasKit.startTime) };
}
