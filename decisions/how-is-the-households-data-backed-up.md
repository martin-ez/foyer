# How is the household's data backed up?
Decided in #56

**Applies when:** adding or changing what the household stores, adding a storage change, changing the household's alarm, restoring the household, or changing what a device does when the household it talks to was restored.

**Answer:**
- **Rollback, 30 days:** the household's database can be rolled back to any moment in the last 30 days, with Cloudflare's point-in-time recovery for SQLite-backed Durable Objects (`getBookmarkForTime`, then `onNextSessionRestoreBookmark` and a restart). Nothing has to be turned on for it.
- **A weekly copy to R2,** in the bucket `foyer-backups`, bound to the Worker as `BACKUPS`. Previews have no binding and make no copies.
  - **What it holds:** every table of the household's database, Google's ids included, with **Google's tokens left out**: in `google_connections`, `refresh_token` is empty, and `access_token` and `access_token_expires_at` are null. Sessions and capture keys hold only hashes, so they're copied, and people stay signed in after a restore.
  - **Format:** a copy is named after the UTC date it started, such as `2026-12-13`. Under `<name>/`, each table's rows are JSON lines, an object for each row with its columns by name and blobs, such as a stroke's samples, in base64, in chunks numbered from 1: `<name>/<table>/<n>.jsonl`. A chunk holds at most what a pull reply does: 500 rows and 512 KB. `<name>/manifest.json` is written last: the household's latest change (`seq`), the last storage change it ran (`migration`), each table's number of chunks (`tables`), and when the copy started and finished (`startedAt`, `finishedAt`). A copy without a manifest is unfinished: it's never loaded or counted.
  - **When:** 7 days after the last copy started, at 3 in the morning in the time zone of the household's first Google connection, or in UTC without one. The first comes at that hour, at least an hour after the household first starts with the bucket. The household's own alarm makes it, a chunk at each run, running again at once until it's done. A copy whose storage changes while it's made, as after a deploy, starts again. A step that fails is tried again 15 minutes later.
  - **Kept:** the last 4 finished copies. Once a copy finishes, older ones and unfinished ones are deleted, each manifest first, so a copy being deleted counts as unfinished.
  - **The alarm:** copies share the household's one alarm with Google's reads and writes and the live lane. An alarm that's due stays until it has run: only its own run can set a later time in its place.
- **Restoring:** only the owner restores, with `pnpm --filter @foyer/server restore`, never from the app. A restore is all or nothing: everything after that moment is lost for everyone.
  - The script calls the deployed backend at `POST /restore`, with the Worker secret `RESTORE_TOKEN` as a bearer token. Without that secret, the backend refuses every request there.
  - **Rolling back:** `--at <time>` sends `{"at": "<time>"}`. The household is rolled back, restarted, then given a new generation, since the rollback brings back the old one.
  - **Loading a copy:** `--copy <name>` sends `{"copy": "<name>"}` until the answer says it's done. The first request empties the household's database and makes its tables as they were after the copy's last storage change. Each next one loads a chunk, each table after those its rows refer to; a row that refers to one the copy doesn't hold, as when it changed while the copy was made, is left out. The last runs the storage changes newer than the copy's, and gives the household a new generation. Google's tokens are empty, so every member is asked to connect Google again, and Foyer then finds its calendars and events in Google where they were, by the ids the copy kept.
  - While a copy loads, the household refuses sync connections and calls without ending any session, and its alarm does nothing.
- **Devices download the household again after any restore,** because they hold rows newer than the restored household:
  - The `household` table has a `generation` column: a UUID version 7 made at each restore, empty until the first. A new generation closes every connection.
  - `Welcome` carries it, as `generation = 3`.
  - Each device keeps the last generation it saw: the web app in memory, the iPad with its copy of the household. None counts as empty. When `Welcome`'s differs, the device drops everything it received, ink and cursors included, keeps its unsent changes, catches up from the start, sends those changes again, and keeps the new generation (`how-do-devices-stay-in-sync.md`).

**Why:**
- The household relies on Foyer from its first version, so its data can't be lost to a mistake, a bug or a storage change that goes wrong (#56).
- Rollback costs nothing and covers most mistakes, but it lives with the Durable Object: it can't bring back a deleted database, or undo a mistake noticed after 30 days. The weekly copy covers both, and R2 is free up to 10 GB.
- Google's tokens open people's Google accounts, and a copy kept outside the household mustn't. Google's ids let a restored household find its calendars and events again instead of making them anew.
- Chunks the size of a pull reply keep each run of the alarm short, as Cloudflare's free plan only tolerates going over 10 ms of CPU now and then (#4, #107). The household's own alarm needs no second way to wake it.
- A due alarm put off by a later time holds up Google's reads and writes, by up to a week behind a copy (#500).
- A restore in the app would let anyone signed in wipe everyone's recent work; a token only the owner holds keeps it deliberate.
- After a restore, devices hold rows numbered higher than the restored household's, which they'd keep over the restored ones, and cursors past its latest change. Starting over from a new generation replaces what they hold, while their unsent changes, which exist nowhere else, are sent again.

**Rejected:**
- Exporting the household's data, as a zip of its rows as JSON, typed text as Markdown and pages as PDFs: not needed for now.
- A Cron Trigger for the copies, a second way to wake the household beside its alarm.
- Restoring from the app.
