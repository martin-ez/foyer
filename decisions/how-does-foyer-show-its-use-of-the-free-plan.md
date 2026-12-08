# How does Foyer show how much of Cloudflare's free plan it uses?
Decided in #367

**Applies when:** changing what the Usage panel shows, where its numbers come from or who sees it, or adding a limit of the free plan that Foyer could run into.

**Answer:**
- **Usage, in the account menu,** shows a few numbers, each against its own free limit, for the period that limit covers: today, by UTC, for the daily limits, and storage in total. Only today, never earlier days. It says when the numbers were read, since they run a few minutes behind, and when today's limits start again at midnight UTC, both in the device's own time.
  - **Requests** today, against 100,000: whichever is closer to its limit of the account's two counts, the Worker's and the Durable Objects', each with a limit of 100,000 a day. Requests for the web app's files are free. Each message a device sends counts as one request.
  - **Real-time updates** today: the positions devices sent on the live lane, against its 33,333 a day (`what-does-the-live-lane-send.md`).
  - **Storage** in total, against 5 GB.
  - **Saves** today, against 100,000 rows written.
  - **Reads** today, against 5 million rows read.
- **The numbers are the whole Cloudflare account's,** since the free plan's limits are, with the preview's part shown apart. Real-time updates are the household's own count, so they have no preview part.
- **They come from `foyer.usage.v1.UsageService.GetUsage`,** which the app calls only when Usage opens. The backend reads real-time updates from the household's stored count, and the rest from Cloudflare's GraphQL Analytics API, in one call, with two secrets: `CLOUDFLARE_ANALYTICS_TOKEN`, a token with only the "Account Analytics: Read" permission, and `CLOUDFLARE_ACCOUNT_ID`. Both are optional and set outside the repository. A number the backend can't read is left out of the answer, and Usage says it isn't available here. Nothing new is stored.
- **Every member sees it,** as any signed-in call allows (`how-do-people-sign-in.md`). It shows only totals for the whole account, and Foyer has no admin role (`what-is-a-household-and-who-can-join-it.md`).
- **The words are plain, not Cloudflare's,** in the panel and in the contract: requests, real-time updates, storage, saves and reads.

**Why:**
- The household relies on Foyer staying within the free plan, whose daily limits stop it until midnight UTC once one is reached, as a measurement on the preview showed (#289).
- The limits are the whole account's, and the preview shares them, so the account's totals are what stop the household, and the preview's part says how much of that a measurement took.
- Reading Cloudflare's analytics only when Usage opens costs one call to Cloudflare and a few requests, and stores nothing.

**Rejected:**
- Earlier days, or a full dashboard: Cloudflare's own dashboard has them.
- Counting requests in the household itself, which would cost a write for each one and miss what only Cloudflare counts.
