# How does Foyer show how much of Cloudflare's free plan it uses?
Decided in #367, #1045, #1091, #1053, #1059, #1057 and #1322

**Applies when:** changing what Settings says of the free plan's limits, where its numbers come from or who sees it, or adding a limit Foyer could reach.

**Answer:**
- **Settings shows two bars:** storage, which shows everything stored or the pictures alone, whichever is closer to its limit, and today's syncing, which shows whichever daily limit is closest to its end.
- **"All limits", a page of its own,** shows nine numbers against their limits, when they were read and when the daily ones start again, at midnight UTC, in the device's time:
  - **Requests** today, against 100,000: whichever of the account's two counts, the Worker's and the Durable Objects', each limited to 100,000 a day, is closer to its limit. Requests for the web app's files are free; each message a device sends counts as one.
  - **Real-time updates** today: typing and holding lines, against 33,333 a day (`how-do-people-see-who-else-is-on-a-page.md`).
  - **Storage** in total, against 5 GB, and **pictures,** against 1.5 GB (`where-are-pictures-kept.md`).
  - **Saves** today, against 100,000 rows written.
  - **Reads** today, against 5 million rows read.
  - **Connected apps** today, against 5,000: how much of the connections' share is used (`how-do-people-sign-in.md`). It's their requests, or their rows written or read when those are closer to the end of the share. It isn't part of today's syncing, since its end stops only them.
  - **Words in pictures** today, against 200 pictures: how many Foyer read the words in, so that search finds them (`how-does-search-work.md`). It isn't part of today's syncing either, since its end only has the rest wait for the next day.
  - **Search by meaning** in the last 24 hours, against 10,000 units: what searches, indexing and reading the words in pictures took (`how-does-search-work.md`). It's always there. Room comes back as each use gets a day old, not at midnight, so what the page says of when limits start again leaves it out. It isn't part of today's syncing, and the gear gets no red dot for it, since nothing else stops at its end.
- **The numbers are the whole Cloudflare account's,** as the limits are, but for real-time updates, connected apps, words in pictures and pictures, which are the household's own counts.
- **They come from `foyer.documents.v1.UsageService.GetUsage`.** The household's own come from its store, the rest from Cloudflare's GraphQL Analytics API in one call, with two optional secrets set outside the repository: `CLOUDFLARE_ANALYTICS_TOKEN`, with only the "Account Analytics: Read" permission, and `CLOUDFLARE_ACCOUNT_ID`. A number the backend cannot read is left out. Nothing new is stored, and any member can ask.
- **They're read when the menu or Settings opens,** at most once every five minutes on each device.
- **From 80% a bar turns red,** and Settings says what happens at the end of it, and that it's about pictures when they are what's closer. Near a daily limit, the gear in the menu gets a red dot.
- **At the end of a limit:** with the storage full, or the pictures at their own limit, pictures can't be added. The pictures count as full once the largest one wouldn't fit, since the household refuses a picture that would pass the limit. At a daily limit, changes wait on each device until it starts again, except the real-time updates', which only stops others from seeing words as they're typed. At the end of the connected apps' share, only they stop. At the end of the words in pictures, only finding new pictures by their words waits. At the end of search by meaning, Search finds only words until room comes back, which "All limits" says under its bar.
- **The words are plain, not Cloudflare's,** in Settings and the contract: requests, real-time updates, storage, saves and reads.

**Why:**
- The household relies on Foyer staying within the free plan, whose daily limits stop it until midnight UTC once one is reached, as a measurement on the preview showed (#289).
- People see two bars because those are the two things that can go wrong: the storage fills up for good, and syncing stops for the day. Which of the daily limits it is matters only to someone who looks further.
- Pictures have a limit of their own, 1.5 GB of the 5 GB. A bar of everything stored alone would show about 30% when they start being refused.
- The gear's red dot has to be known before anyone opens Settings, so the menu asks too. Five minutes keeps that to a few requests, and Cloudflare's numbers lag by as much anyway.

**Rejected:**
- Earlier days, or a full dashboard: Cloudflare's dashboard has them.
- Counting requests in the household: a write for each, and it misses what only Cloudflare counts.
- Telling every open device over sync when a limit is near: a new message there, and the backend checking the analytics on its own.
- Leaving the pictures' limit out of the bar and only saying it when one is refused: nobody would be warned beforehand.
- Showing the preview's part: people look to know whether something is about to stop, and the total says that.
