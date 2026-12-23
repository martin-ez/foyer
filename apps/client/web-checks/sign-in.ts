import { type Page, test } from "@playwright/test";
import { withoutExpoBadge } from "./browser";

/** The member the checks sign in as, unless a check needs another. */
export const member = "you@example.com";

/** A second member, for checks that need two people in the household. */
export const housemate = "housemate@example.com";

/** Everyone the checks' backend lets in, in place of `HOUSEHOLD_MEMBERS` in `.dev.vars`. */
export const checksHouseholdMembers = [member, housemate];

/** The token the checks' backend takes from the owner's scripts, in place of `RESTORE_TOKEN` in
 *  `.dev.vars`. */
export const checksRestoreToken = "checks";

/** The name of the household of the check that's running: one of its own on the checks' backend,
 *  which starts empty, named after the check's id in its viewport and which time it runs. */
export function checksHousehold(): string {
  const { testId, repeatEachIndex, retry } = test.info();
  return [testId, repeatEachIndex, retry].join("-");
}

/** Signs in to the checks' backend without Google, as `email`, in the check's own household, which
 *  returns to the web app at `address`. A check that needs two people signs both in, to the same
 *  household. */
export async function signIn(page: Page, email = member, address = "/") {
  const query = new URLSearchParams({ email, household: checksHousehold(), return: address });
  await withoutExpoBadge(page.context());
  await page.goto(`/auth/dev?${query}`);
}
