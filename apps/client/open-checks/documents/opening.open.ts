import { newAppAddress } from "@foyer/shared/documents";
import { measureOpens } from "../measure";

const newApp = {
  name: "the new app",
  address: newAppAddress,
  watch: watchForPage,
  untilOpen: async (page) => {
    const shown = await page.waitForFunction(whenPageShowed, null, { timeout: 120_000 });
    return { "page shows": await shown.jsonValue() };
  },
} satisfies Parameters<typeof measureOpens>[0];

measureOpens(newApp, async (open) => {
  await (await open("first open")).close();
});

function watchForPage() {
  const look = () => {
    if (document.querySelector('[role="heading"], h1')) performance.mark("page shows");
    else requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

function whenPageShowed() {
  const [mark] = performance.getEntriesByName("page shows");
  return mark ? Math.round(mark.startTime) : 0;
}
