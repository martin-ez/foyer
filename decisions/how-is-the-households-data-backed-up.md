# How is the household's data backed up?
Decided in #56, #230, #732, #1035, #1051, #1082, #1130, #1053, #1246, #1054, #1059 and #1056

**Applies when:** adding or changing what the household holds, adding a storage change, changing the household's alarm, or restoring the household.

**Answer:**
- **Rollback, 30 days:** the database can be rolled back to any moment in the last 30 days with Cloudflare's point-in-time recovery for SQLite-backed Durable Objects (`getBookmarkForTime`, then `onNextSessionRestoreBookmark` and a restart). Nothing needs turning on.
- **A weekly copy to R2,** in the bucket `foyer-backups`, bound to the Worker as `BACKUPS`. The local backend keeps its own on the computer.
  - **Previews make no copies.** They get the same bucket as `COPIES`, to load one of the household's copies, and the backend only lists and reads there. A binding can't be made read-only, so only the code keeps a branch from writing to it.
  - **Where:** in the bucket's folder `documents/`, which is part of their names, such as `documents/2027-01-17`. The household only ever lists, counts, loads or deletes copies in that folder.
  - **Contents:** every table, Google's ids included, but **not Google's tokens**: in `google_connections`, `refresh_token` is empty and `access_token` and `access_token_expires_at` are null, and `google_revocations`, which holds only tokens waiting to be revoked, is left out, as is `other_events`, the events of members' other calendars, which the household reads from Google again. So are `search_pieces`, `search_waiting` and `search_units`, since what search needs is made again after a restore (`how-does-search-work.md`). Sessions and capture keys hold only hashes, so they are copied, and people stay signed in after a restore. A restore ends every connected app, so `connection_keys`, `connection_codes` and `connection_actions` are left out (`how-do-people-sign-in.md`).
  - **Format:** a copy is named by its folder and the UTC date it started. Each table's rows are JSON lines, one object per row with columns by name and blobs, such as samples, in base64, in chunks numbered from 1: `<name>/<table>/<n>.jsonl`. A blob over 64 KB, such as a picture, is a file of its own, as it is, at `<name>/files/<table>/<rowid>-<column>`, and its row holds `{"file": "<table>/<rowid>-<column>"}` in its place. A chunk holds at most what a pull reply does, 500 rows and 512 KB, counting the files its rows name, but always at least one row. `<name>/manifest.json` is written last, with the latest change (`seq`), the last storage change run (`migration`), each table's number of chunks (`tables`), and when the copy started and finished (`startedAt`, `finishedAt`). A copy without a manifest is unfinished, and is never loaded or counted.
  - **When:** 7 days after the last copy started, at 3 in the morning in the time zone of the household's first Google connection, or UTC without one. The first comes at that hour, at least an hour after the household first starts with the bucket.
  - **On request,** the owner can start one now, with `pnpm --filter @foyer/server copy`, which calls `POST /copy` as restoring calls `/restore`. It is made the same way, and its name ends in a number when the day has a finished one already, such as `documents/2027-01-17-2`.
  - **How:** the store's own alarm writes one chunk, with its files, per run, running again at once until done. A copy whose storage changes meanwhile, as after a deploy, starts again. A failed step is retried 15 minutes later.
  - **Kept:** the last 4 finished copies. When a copy finishes, older and unfinished ones are deleted, manifest first, so a copy being deleted counts as unfinished.
  - **The alarm** is shared with Google's reads and writes and the live lane. A due alarm stays until it runs: only its own run can set a later time.
- **Restoring:** only the owner restores, with `pnpm --filter @foyer/server restore`, never from the app. It is all or nothing: everything after that moment is lost for everyone.
  - **Never to before the switch from the paper app:** the household then had nobody's sign-ins here, so rolling back to it is refused.
  - The script calls the deployed backend at `POST /restore` with the Worker secret `RESTORE_TOKEN` as a bearer token. Without that secret, the backend refuses every request there. `{"list": true}` answers with the finished copies' names, newest first, as `{"copies": [...]}`.
  - **Rolling back:** `--at <time>` sends `{"at": "<time>"}`. The household rolls back, restarts, and takes a new generation, since the rollback brings back the old one.
  - **Loading a copy:** `--copy <name>`, or `--copy latest` for the newest, sends `{"copy": "<name>"}` until the answer says it is done. The first request empties the database and makes its tables as they were after the copy's last storage change. Each next one loads a chunk, each table after those its rows refer to; a row referring to one the copy lacks, as when it changed during the copy, is left out. The last runs the storage changes newer than the copy's, and gives the household a new generation. Google's tokens are empty, so every member connects Google again, and Foyer finds its calendars and events where they were, by the ids the copy kept. Google tokens that were waiting to be revoked are kept through the load, and still revoked after it.
  - **Google stays right about events** after either restore: once a member's Google Calendar is connected, whatever was deleted, added or changed in Foyer's calendars since that moment comes back from Google. So a restore can't bring back an event that was deleted since.
  - **Every connected program has to connect again** after either restore, since one that was removed since that moment would work again (`how-do-people-sign-in.md`).
  - While a copy loads, the household refuses sync connections and calls, without ending any session, and its alarm does nothing.
  - **Into a preview:** `pnpm --filter @foyer/server preview --copy latest` deploys the preview with a restore token made for it alone, then loads the copy there (`how-do-changes-reach-the-household.md`). Only people on the allowlist can open what it holds.
- **Generation:** the `household` table's `generation` is a UUID version 7 made at each restore. A new generation closes every connection, and devices download the household again (`how-do-devices-stay-in-sync.md`).

**Why:**
- The household relies on Foyer from its first version, so its data must survive a mistake, a bug or a failed storage change (#56).
- Rollback is free and covers most mistakes, but lives with the Durable Object: it cannot bring back a deleted database or undo a mistake noticed after 30 days. The weekly copy covers both, and R2 is free up to 10 GB.
- Google's tokens open people's Google accounts, and a copy kept outside the household must not. Google's ids let a restored household find its calendars and events instead of making them anew.
- Chunks the size of a pull reply keep each alarm run short, as the free plan only tolerates going over 10 ms of CPU now and then (#4, #107). The household's own alarm needs no second way to wake it.
- A picture kept as a file costs an alarm run no encoding, where 1.5 MB in base64 took about 40 ms of CPU to write and 90 ms to read (#1035). Kept inside its copy, a copy is complete on its own and goes with everything in it. With pictures at their 1.5 GB limit, four copies take about 6 GB, which is within what's free.
- Trying a change on the household's real data needs a copy where the change runs, and a preview is thrown away afterwards (#1035).
- A due alarm put off by a later time would hold up Google's reads and writes by up to a week behind a copy (#500).
- Keeping Google right about events after a restore needed nothing built (#1130).
- A restore in the app would let anyone signed in wipe everyone's recent work; a token only the owner holds keeps it deliberate.

**Rejected:**
- Exporting the household as a zip of JSON rows, typed text as Markdown and pages as PDFs: not needed for now.
- A Cron Trigger for the copies: a second way to wake the household beside its alarm.
- Pictures in base64 in a chunk of their own: chunks of up to 2.2 MB, and the CPU above.
- Each picture's files once, shared by every copy: less storage, but a mistake in deleting them would take a picture out of every copy.
- A bucket of its own for previews: a branch could never write to the household's copies, but each copy tried would first be copied there.
- Restoring from the app.
- Making Foyer right about events after a restore, by writing each member's Foyer calendar again (#1130): it would also lose what they added or changed in Google since.
- Turning Google Calendar off for everyone at a restore, so that connecting makes new calendars (#1130): events would show twice until each person deletes the old one.
