# How is the household's data backed up?
Decided in #56, #230 and #732

**Applies when:** adding or changing what the household stores, adding a storage change, changing the household's alarm, or restoring the household.

**Answer:**
- **Rollback, 30 days:** the database can be rolled back to any moment in the last 30 days with Cloudflare's point-in-time recovery for SQLite-backed Durable Objects (`getBookmarkForTime`, then `onNextSessionRestoreBookmark` and a restart). Nothing needs turning on.
- **A weekly copy to R2,** in the bucket `foyer-backups`, bound to the Worker as `BACKUPS`. Previews have no binding and make no copies.
  - **Not bound yet:** deploys bind no bucket, so the household makes no copies until #631.
  - **Contents:** every table, Google's ids included, but **not Google's tokens**: in `google_connections`, `refresh_token` is empty and `access_token` and `access_token_expires_at` are null, and `google_revocations`, which holds only tokens waiting to be revoked, is left out, as is `other_events`, the events of members' other calendars, which the household reads from Google again. Sessions and capture keys hold only hashes, so they are copied, and people stay signed in after a restore.
  - **Format:** a copy is named by the UTC date it started, such as `2026-12-13`. Each table's rows are JSON lines, one object per row with columns by name and blobs, such as samples, in base64, in chunks numbered from 1: `<name>/<table>/<n>.jsonl`. A chunk holds at most what a pull reply does: 500 rows and 512 KB. `<name>/manifest.json` is written last, with the latest change (`seq`), the last storage change run (`migration`), each table's number of chunks (`tables`), and when the copy started and finished (`startedAt`, `finishedAt`). A copy without a manifest is unfinished, and is never loaded or counted.
  - **When:** 7 days after the last copy started, at 3 in the morning in the time zone of the household's first Google connection, or UTC without one. The first comes at that hour, at least an hour after the household first starts with the bucket.
  - **How:** the household's own alarm writes one chunk per run, running again at once until done. A copy whose storage changes meanwhile, as after a deploy, starts again. A failed step is retried 15 minutes later.
  - **Kept:** the last 4 finished copies. When a copy finishes, older and unfinished ones are deleted, manifest first, so a copy being deleted counts as unfinished.
  - **The alarm** is shared with Google's reads and writes and the live lane. A due alarm stays until it runs: only its own run can set a later time.
- **Restoring:** only the owner restores, with `pnpm --filter @foyer/server restore`, never from the app. It is all or nothing: everything after that moment is lost for everyone.
  - The script calls the deployed backend at `POST /restore` with the Worker secret `RESTORE_TOKEN` as a bearer token. Without that secret, the backend refuses every request there.
  - **Rolling back:** `--at <time>` sends `{"at": "<time>"}`. The household rolls back, restarts, and takes a new generation, since the rollback brings back the old one.
  - **Loading a copy:** `--copy <name>` sends `{"copy": "<name>"}` until the answer says it is done. The first request empties the database and makes its tables as they were after the copy's last storage change. Each next one loads a chunk, each table after those its rows refer to; a row referring to one the copy lacks, as when it changed during the copy, is left out. The last runs the storage changes newer than the copy's, and gives the household a new generation. Google's tokens are empty, so every member connects Google again, and Foyer finds its calendars and events where they were, by the ids the copy kept.
  - While a copy loads, the household refuses sync connections and calls, without ending any session, and its alarm does nothing.
- **Generation:** the `household` table's `generation` is a UUID version 7 made at each restore, empty until the first. A new generation closes every connection, and devices download the household again (`how-do-devices-stay-in-sync.md`).

**Why:**
- The household relies on Foyer from its first version, so its data must survive a mistake, a bug or a failed storage change (#56).
- Rollback is free and covers most mistakes, but lives with the Durable Object: it cannot bring back a deleted database or undo a mistake noticed after 30 days. The weekly copy covers both, and R2 is free up to 10 GB.
- Google's tokens open people's Google accounts, and a copy kept outside the household must not. Google's ids let a restored household find its calendars and events instead of making them anew.
- Chunks the size of a pull reply keep each alarm run short, as the free plan only tolerates going over 10 ms of CPU now and then (#4, #107). The household's own alarm needs no second way to wake it.
- A due alarm put off by a later time would hold up Google's reads and writes by up to a week behind a copy (#500).
- A restore in the app would let anyone signed in wipe everyone's recent work; a token only the owner holds keeps it deliberate.

**Rejected:**
- Exporting the household as a zip of JSON rows, typed text as Markdown and pages as PDFs: not needed for now.
- A Cron Trigger for the copies: a second way to wake the household beside its alarm.
- Restoring from the app.
