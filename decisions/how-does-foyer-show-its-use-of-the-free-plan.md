# How does Foyer show how much of Cloudflare's free plan it uses?
Decided in #367, #1045 and #1091

**Applies when:** changing what the Usage panel shows, where its numbers come from or who sees it, or adding a limit of the free plan Foyer could reach.

**Answer:**
- **Usage, in the account menu,** shows a few numbers against their free limits, for the period each covers: today by UTC for daily limits, the total for storage. Never earlier days. It says when the numbers were read, since they lag a few minutes, and when the daily limits reset at midnight UTC, both in the device's time.
  - **Requests** today, against 100,000: whichever of the account's two counts, the Worker's and the Durable Objects', each limited to 100,000 a day, is closer to its limit. Requests for the web app's files are free; each message a device sends counts as one.
  - **Real-time updates** today: positions and typing sent on the live lane, against its 33,333 a day (`how-do-people-see-who-else-is-on-a-page.md`).
  - **Storage** in total, against 5 GB.
  - **Saves** today, against 100,000 rows written.
  - **Reads** today, against 5 million rows read.
- **The numbers are the whole Cloudflare account's,** as the limits are, with the preview's part shown apart. Real-time updates are the household's own count, so they have no preview part.
- **They come from `foyer.usage.v1.UsageService.GetUsage`,** called only when Usage opens. Real-time updates come from the household's stored count, the rest from Cloudflare's GraphQL Analytics API in one call, with two optional secrets set outside the repository: `CLOUDFLARE_ANALYTICS_TOKEN`, with only the "Account Analytics: Read" permission, and `CLOUDFLARE_ACCOUNT_ID`. A number the backend cannot read is left out, and Usage says it is not available here. Nothing new is stored.
- **Every member sees it,** as any signed-in call: it shows only account totals, and Foyer has no admin role.
- **The words are plain, not Cloudflare's,** in the panel and the contract: requests, real-time updates, storage, saves and reads.

**In the new app** (`how-is-foyer-being-rebuilt-around-documents.md`):
- **Settings shows two bars:** storage, which shows everything stored or the pictures alone, whichever is closer to its limit, and today's syncing, which shows whichever daily limit is closest to its end. "All limits", a page of its own, shows the six numbers against their limits, when they were read and when the daily ones start again.
- **From 80% a bar turns red,** and Settings says what happens at the end of it, and that it's about pictures when they are what's closer. Near a daily limit, the gear in the menu gets a red dot.
- **The numbers come from a call of its own,** `foyer.documents.v1.UsageService.GetUsage`, as today's come from today's: the same analytics, with the new store's own counts of real-time updates and of what its pictures take. It leaves out the preview's part. Nothing new is stored, and any member can ask.
- **They're read when the menu or Settings opens,** at most once every five minutes on each device.
- **At the end of a limit:** with the storage full, or the pictures at their own limit (`where-are-pictures-kept.md`), pictures can't be added. The pictures count as full once the largest one wouldn't fit, since the household refuses a picture that would pass the limit. At a daily limit, changes wait on each device until it starts again, except the real-time updates', which only stops others from seeing words as they're typed.

**Why:**
- The household relies on Foyer staying within the free plan, whose daily limits stop it until midnight UTC once one is reached, as a measurement on the preview showed (#289).
- The limits are the account's and the preview shares them, so the account's totals are what stop the household, and the preview's part shows how much a measurement took.
- Reading the analytics only when Usage opens costs one call to Cloudflare and a few requests, and stores nothing.
- In the new app, people see two bars because those are the two things that can go wrong: the storage fills up for good, and syncing stops for the day. Which of the daily limits it is matters only to someone who looks further.
- Pictures have a limit of their own, 1.5 GB of the 5 GB. A bar of everything stored alone would show about 30% when they start being refused.
- The gear's red dot has to be known before anyone opens Settings, so the menu asks too. Five minutes keeps that to a few requests, and Cloudflare's numbers lag by as much anyway.

**Rejected:**
- Earlier days, or a full dashboard: Cloudflare's dashboard has them.
- Counting requests in the household: a write for each, and it misses what only Cloudflare counts.
- In the new app, telling every open device over sync when a limit is near: a new message there, and the backend checking the analytics on its own.
- In the new app, leaving the pictures' limit out of the bar and only saying it when one is refused: nobody would be warned beforehand.
- In the new app, showing the preview's part: people look at Usage to know whether something is about to stop, and the total says that.
