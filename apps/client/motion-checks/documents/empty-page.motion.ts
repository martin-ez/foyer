import { newAppAddress } from "@foyer/shared/documents";
import { expect } from "@playwright/test";
import { signIn } from "../../web-checks/sign-in";
import { test } from "../measure";

test("answers a touch on the new app's empty page", async ({ page, measure }) => {
  await signIn(page, undefined, newAppAddress);
  const title = page.getByRole("heading", { name: "Foyer" });
  await expect(title).toBeVisible();

  await measure("touches the new app's empty page", {
    act: () => page.touchscreen.tap(20, 200),
    arrived: () => expect(title).toBeVisible(),
  });
});
