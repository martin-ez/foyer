import { measureOpens } from "./measure";
import { filesKept, todaysApp } from "./open";

measureOpens(todaysApp, async (open) => {
  const first = await open("first open");
  await filesKept(first);
  await first.close();
  await (await open("re-open")).close();
  await (await open("offline open")).close();
});
