# How does Foyer show how much of Cloudflare's free plan it uses?
Decided in #367, #1045, #1059, #1057, #1091 and #1322

**Applies when:** changing what Settings says of the free plan's limits, where its numbers come from or who sees it, or adding a limit Foyer could reach.

**Answer:**
- **Settings shows two bars:** storage, for everything stored or for the pictures alone, whichever is closer to its limit, and today's syncing, for whichever daily limit is closest to its end.
- **"All limits", a page of its own, shows each number against its limit:**

  | | Limit | At its end |
  | --- | --- | --- |
  | Requests | 100,000 a day | Changes wait on each device until midnight UTC |
  | Saves | 100,000 rows written a day | The same |
  | Reads | 5 million rows read a day | The same |
  | Real-time updates | 33,333 a day | Others see words only once they're saved |
  | Storage | 5 GB | Pictures can't be added, though this may stop every save (#1403) |
  | Pictures | 1.5 GB | Pictures can't be added |
  | Connected apps | Their share of the day (`how-do-programs-connect-to-foyer.md`) | Only they stop |
  | Words in pictures | 200 pictures a day | The rest are read the next day |
  | Search | 10,000 units in 24 hours | Search finds only words until room comes back |

  The last three aren't part of today's syncing, since nothing else stops at their end.
- **From 80% a bar turns red,** and Settings says what happens at its end. Near a daily limit, the gear in the menu gets a red dot, but not for search.
- **The numbers are the whole Cloudflare account's,** as the limits are, from Cloudflare's analytics. Real-time updates, connected apps and the two about pictures are the household's own counts. One that can't be read is left out.
- **They're read when the menu or Settings opens,** at most every five minutes on each device. Every member can see them.
- **The words are plain, not Cloudflare's,** in Settings and in the contract.

**Why:**
- The household relies on Foyer staying within the free plan, whose daily limits stop it until midnight UTC.
- Two things can go wrong: the storage fills up for good, or syncing stops for the day. Which daily limit it is matters only to someone who looks further.
- Pictures are refused at 1.5 GB, when a bar of everything stored would show only about 30%.
- The gear's red dot has to be known before anyone opens Settings, so the menu asks too. Cloudflare's numbers lag by about five minutes anyway.

**Rejected:**
- Earlier days, or a full dashboard: Cloudflare's own has them.
- Counting requests in the household: a write for each, and it misses what only Cloudflare counts.
- Telling every open device when a limit is near: a new message over sync, and the backend checking the analytics on its own.
- Saying that pictures have a limit only once one is refused: nobody would be warned.
- Showing the preview's part: people look to know whether something is about to stop, and the total says that.
