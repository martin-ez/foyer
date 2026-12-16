import { test } from "@playwright/test";
import { checksHousehold, member } from "../web-checks/sign-in";
import { filesKept, measureOpen, networks, repeats } from "./open";

for (const network of networks) {
  test(`opens the app on ${network.name}`, async ({ browser }, testInfo) => {
    for (let time = 1; time <= repeats; time++) {
      const context = await browser.newContext(testInfo.project.use);
      await context.request.get(
        `/auth/dev?email=${encodeURIComponent(member)}&household=${checksHousehold()}`,
      );

      const first = await measureOpen(context, network, "first open");
      await filesKept(first);
      await first.close();
      await (await measureOpen(context, network, "re-open")).close();
      await (await measureOpen(context, network, "offline open")).close();

      await context.close();
    }
  });
}
