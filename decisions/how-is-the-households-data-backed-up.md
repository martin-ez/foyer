# How is the household's data backed up?
Decided in #56, #1035, #1059 and #1130

**Applies when:** adding or changing what the household stores, adding a storage change, changing the household's alarm, or restoring the household. The steps are in `apps/server/README.md`.

**Answer:**
- **Rollback, 30 days:** the household can go back to any moment in the last 30 days, with Cloudflare's point-in-time recovery for Durable Objects, which needs nothing turned on.
- **A weekly copy to R2,** in the bucket `foyer-backups`, in its folder `documents/`, at 3 in the morning. The last 4 are kept. `pnpm --filter @foyer/server copy` makes one at any time.
  - **It holds every table,** pictures included, but for Google's tokens, the keys and codes of connected programs, and what can be made or read again, which are search's index and the events of members' other calendars. Sessions and capture keys hold only hashes, so they're copied, and people stay signed in after a restore.
  - **A table is copied in JSON lines,** in chunks of at most 500 rows and 512 KB, and each blob over 64 KB, such as a picture, as a file of its own. `manifest.json` is written last, and a copy without one is never loaded or counted.
  - **The household's alarm makes it,** a chunk at a time. Everything the household does on its own shares that one alarm, such as reading Google, so a due one stays until it runs, and only its own run can set a later time.
  - **Previews make none.** One that's deployed to hold a copy reads the household's.
- **Restoring takes the `RESTORE_TOKEN` secret,** with `pnpm --filter @foyer/server restore`, and is never done from the app. It rolls back to a moment or loads a copy, and everything after that is lost for everyone. A household that began in the paper app, which documents replaced on 24 December 2026, can't go back to before its switch.
- **After a restore:**
  - Devices download the household again, since its `generation` is new, and send what they hadn't sent (`how-do-devices-stay-in-sync.md`).
  - **Every connected program has to connect again,** since one that was removed since would work again.
  - **Google is right about events:** whatever was added, changed or deleted in Foyer's calendars since then comes back from Google, so an event that was deleted stays deleted. After a copy, each member connects Google again first, and Foyer finds its calendars and events by the ids the copy kept.

**Why:**
- The household relies on Foyer, so its data must survive a mistake, a bug or a failed storage change. Rollback is free and covers most of them, but it can't bring back a deleted database, or undo a mistake noticed after 30 days. The weekly copy covers both, and R2 is free up to 10 GB.
- Google's tokens open people's Google accounts, so no copy outside the household may hold them.
- Small chunks keep each run short, as the free plan tolerates more than 10 ms of CPU only now and then. A picture in base64 took about 40 ms to write and 90 ms to read, and as a file none.
- Each copy is complete on its own and goes with everything in it. With pictures at their limit of 1.5 GB, four take about 6 GB.
- A change that needs the household's real data can be tried on a preview, which is thrown away afterwards.
- A restore in the app would let anyone signed in wipe everyone's recent work.

**Rejected:**
- An export as a zip of the household's rows, text and pages: not needed for now.
- A Cron Trigger for the copies: a second way to wake the household, beside its alarm.
- Each picture's files once, shared by every copy: a mistake in deleting them would take a picture out of all of them.
- A bucket of its own for previews: each copy tried would first be copied there.
- Making Foyer right about events after a restore, or turning Google Calendar off for everyone: people would lose what they changed in Google since, or see events twice.
