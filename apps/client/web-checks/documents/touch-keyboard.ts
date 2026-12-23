import type { Page } from "@playwright/test";

/** Lays a keyboard `height` points tall over the foot of the window, or takes it away at 0, as a
 *  browser on a phone does: its visual viewport leaves that much of the window below it. */
export async function showTouchKeyboard(page: Page, height: number) {
  await page.evaluate((keyboard) => {
    const viewport = window.visualViewport;
    if (!viewport) throw new Error("There's no visual viewport.");
    Object.defineProperty(viewport, "height", {
      configurable: true,
      get: () => window.innerHeight - keyboard,
    });
    viewport.dispatchEvent(new Event("resize"));
  }, height);
}
