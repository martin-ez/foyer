import { expect, type Page } from "@playwright/test";
import { checksRestoreToken } from "../sign-in";

const conversionTakes = 60_000;

async function ask(page: Page, path: string, asked: object) {
  const answer = await page.request.post(path, {
    data: asked,
    headers: { Authorization: `Bearer ${checksRestoreToken}` },
  });
  expect(answer.ok(), await answer.text()).toBe(true);
  return answer.json();
}

/** Takes a step of the switch for the household `page` is signed in to, as the owner's script does. */
export async function takeStep(
  page: Page,
  step: "freeze" | "unfreeze" | "switch" | "google" | "go-back",
) {
  await ask(page, "/switch", { step });
}

/** Converts the household `page` is signed in to into the new app's store, as the owner's script
 *  does, and expects every check to pass. */
export async function convert(page: Page) {
  let step = await ask(page, "/convert", { start: "" });
  const until = Date.now() + conversionTakes;
  while (!step.done && Date.now() < until) step = await ask(page, "/convert", {});
  expect(step.checks.filter(({ passed }: { passed: boolean }) => !passed)).toEqual([]);
}
