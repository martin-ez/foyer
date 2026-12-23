# How do devices stay in sync with the household?
Decided in #14, #18, #21, #25, #26, #56, #107, #151, #220, #256, #268, #334, #772, #1032, #1036, #1038 and #1051

**Applies when:** storing, changing or deleting anything devices hold, adding a kind of change or row, making one action send several changes, deciding which devices receive something, changing how devices connect, catch up or send changes, or changing what a device does after the household is restored. What devices store themselves is in `what-do-devices-keep-offline.md`.

**Answer:**
- **Rows and changes:**
  - The household stores the current version of each row, with `seq`, the number of its last change.
  - Devices send changes, such as `SpaceRename`, each with an id the device makes (`what-does-an-id-look-like.md`).
  - The household applies a change, then gives it the next number in its one sequence, kept in the `household` table. A change that loses a conflict gets a number too; a refused change does not.
  - A deleted row leaves a tombstone in `tombstones`: its kind, id, `seq` and `visible_to`, who could see it (empty when every member could), without its contents.
  - A row that moves out of a member's sight, such as a task moved from a shared space to an Inbox, leaves a row in `hidden_rows` for each member who lost sight of it: kind, id, member and the move's `seq`. They receive it as deleted. If it moves back into sight, they receive it again and their hidden rows go.
  - The household remembers each change's result, by id, in `changes` for 90 days, the life of an unused session. A change sent again gets the same answer and has no other effect.
- **Conflicts: the change made last wins, by the device's clock.**
  - Each change carries `at`, when the person made it. The household keeps that time and the change id next to each value it sets, such as a space's `name_at` and `name_change_id`.
  - A change replaces a value only if its `at` is later. Equal times go to the larger change id.
  - Changes to different values never conflict.
  - An `at` later than the household's clock counts as the household's time, so a fast clock cannot win forever.
  - The household's own changes, such as those read from Google Calendar, use the time they were made there.
- **Who receives what:** each row belongs to the household (such as members), a space, or one member (such as their Google connection). Household rows go to all members, a space's rows to the members who see it (`what-is-a-space-and-who-can-see-it.md`), and a member's rows to them alone. Stickers, strokes and text belong to their page: a calendar page's go to all members, a note's page's to those who see the note's space. Nobody learns of changes in spaces they cannot see.
- **Catch-up:** on connecting, a device pulls from its cursor, then pulls the ink of the pages it holds. The reply holds the current version of each row changed after the cursor, never ink, at most 500 rows, and never splits one change's rows. The device pulls again from the reply's cursor until it is done.
- **While connected,** a device receives every change it can see as soon as it is committed, its own included.
- **Ink:**
  - A device pulls a page's ink when it opens the page, and on connecting for each page it holds, from a cursor it keeps for that page: `Pull {cursor, page_id}`. The reply repeats `page_id` and holds the strokes added or erased after the cursor, erased ones as deleted rows of `ROW_KIND_STROKE`. It holds at most 500 strokes and 512 KB of samples, unless one change alone has more, and never splits one change's strokes. The device pulls again from the reply's cursor until it is done. A pull for a page the member cannot see returns no rows and is done.
  - The household sends each committed stroke, added or erased, as `Updates` to every connection of every member who sees its page, the sender's included. No connection follows a page: the household keeps nothing about which pages a connection holds.
  - A device keeps the strokes of the pages it holds and drops the rest: on the web, the pages it shows, such as a week's days; on the iPad, also the pages it keeps offline.
  - A device moves a page's cursor past received strokes only once a pull of the page has caught up, and only while it has kept every stroke received for it since. So the cursor never skips strokes a pull has not brought. A page whose stroke the device dropped is pulled again from its cursor before it shows.
- **Refused changes:** the household refuses a change it cannot apply, such as renaming someone else's personal space, with a one-sentence reason. The device undoes and drops it, and says it could not be saved. A change that loses a conflict is not refused: it is committed with no effect, and the device receives the row as it now is.
- **Actions:** the changes a device makes for one action stand or fall together, such as a task put under another, which sets its parent and moves its sticker.
  - They share an `action_id`, a UUID version 7 the device makes. A change made alone has none.
  - The device sends them in order, in one push. A push holds at most 10 changes, unless one action has more, which then goes whole in a push of its own.
  - The household applies them in one transaction, in order. If it refuses one, it applies none, and answers each as refused with that one's reason. Committed, each gets its own number. A change that loses a conflict does not undo its action.
  - The device undoes a refused action whole, and says once that it could not be saved.
- **The connection** is a WebSocket at `/sync`, carrying the session as calls do (`how-do-people-sign-in.md`). The Worker checks the session before the connection reaches the household, and takes the web app's cookie only from the backend's own site.
  - Each binary message is one Protocol Buffers message from `foyer.sync.v1`. Devices send `Push {push_id, changes[]}` and `Pull {cursor, page_id}`. The household sends `Welcome {seq, member_id, generation}` on opening, `Updates {rows[]}`, `Committed {push_id, results[]}` after a push's updates, and `PullReply {rows[], cursor, done, page_id}`.
  - The same connection carries the live lane (`how-do-people-see-who-else-is-on-a-page.md`).
  - Devices send the text "ping" every 30 seconds, which the runtime answers with "pong" at no cost in requests. A device connects again after 75 seconds without a message.
  - `member_id` names the session's member. A device that holds another member's data, such as a tab left open while someone else signed in on the same browser, stops without sending anything and opens again as the new member: the web app reloads, the iPad checks its session. The first member's unsent changes stay kept for them.
  - `Frozen {why}` says the household takes no changes, as while it moves to the new app, and why, in a sentence to show. It follows `Welcome`, answers a push, and goes to every open connection when the household freezes. Pulls are still answered. A device keeps what its member changes, and sends it once a connection opens without a `Frozen`: the household closes them all when it can be changed again.
  - `generation` changes at each restore (`how-is-the-households-data-backed-up.md`). A device keeps the last one it saw, none counting as empty. When `Welcome`'s differs, it drops everything it received, ink and cursors included, keeps its unsent changes, catches up from the start, sends those changes again, and keeps the new generation.
  - When a session ends, the household closes its connections with code 4401, and the device stops connecting until someone signs in. After any other drop, the device connects again, waiting longer after each failure, up to 30 seconds, then catches up and sends its unsent changes again as the same changes.

**In the new app** (`how-is-foyer-being-rebuilt-around-documents.md`), whose store is a second Durable Object class, `Documents`:
- **The rules above for changes, conflicts and pulls hold.** The times a row's values were set are kept together in its `set_at`.
- **The changes of one action,** next to each other in a push with the same `action_id`, are made together or not at all.
- **What's gone** is one table, `gone`, which says who each row went for: everyone, one member, or everyone but one.
- **A pull can be for one space,** `Pull {cursor, space_id}`, for a space that was shared since the device last caught up.
- **The connection** is a WebSocket at `/new/sync?device=<id>`, carrying `DeviceMessage`s and `HouseholdMessage`s of `foyer.documents.v1`, in `sync.proto`. The id is one each open app or tab makes for itself. A connection of the same id replaces the one before, with code 4409.
  - `Welcome {member_id, generation}` comes first. `generation` changes when the store is replaced, as by a restore, and a device that kept another one starts its copy over and sends its waiting changes again.
  - `Updates {after, changed}` goes to every device that's connected, the one that made the change included, before its answer. A device that isn't caught up to `after` pulls instead.
  - After a day, the household closes a connection so that the session is checked again.
- **Late words are kept, not dropped.** A change to what a line or a title says can carry `was`, the words it replaces, and `kept_as_id`, the id of a line to keep it in.
  - When it still says `was`, the change always applies, whatever the clocks say.
  - When it doesn't, or another device holds the line, the words become a line of their own: right under the line, or first inside the item whose title they were. A deleted line's go where it was, and to the end of their writer's Inbox when that document is gone or out of their sight.
  - Later changes with the same `kept_as_id` go on in that line.
  - Without `kept_as_id`, as from an agent, the change is refused instead. Without `was`, the one made last wins, as for every other value.
- **A change can wait for someone to leave a line:** deleting it, or what it's in, turning it into an item, and replacing its words without `was`. The household answers `held`, makes nothing and remembers nothing, and answers what builds on it the same way. The device sends it again, as the same change, once the line is free.
- **When a daily limit of the free plan is reached,** the household closes connections with code 4429. Changes wait on each device as offline, and it connects again at the next midnight UTC, or every five minutes within an hour after one, since limits can lift late.

**Why:**
- Catch-up grows with what exists, not with everything ever done, and a new device downloads the household as it is now.
- No history is stored. Ink is most of the data: about 1.75 GB for a busy household over five years, against the account's 5 GB (#4).
- An edit made offline on Monday and synced on Wednesday does not overwrite one made on Tuesday.
- Pulling a page's ink is the same loop as pulling the household. A WebSocket message must stay under 1 MB, and a long stroke can take tens of kilobytes.
- Sending every new stroke to all of a member's devices shows others' writing on weeks and months as it is written, and gives an iPad that goes offline the latest ink of its kept pages, so nobody writes over ink they did not receive (#256). It keeps ink apart from presence and from what each device shows, costs each device all the new ink its member sees, about 1 MB a day for a whole household at the busiest estimate (#4), and stores nothing new.
- Connections drop in bursts with no fault on the server (#4), so every device must reconnect and pull from its cursor.
- A browser's tabs share one session cookie, and signing in does not end the session before it. Without the `member_id` check, a tab open as one member would connect as another, mix their rows, and send the first member's changes under the other's name (#220).
- Cloudflare tolerates going over 10 ms of CPU only now and then. A whole day's changes in one reply took 7 ms (#4). Applying changes costs far more than sending them: a push of 100 changes took 30 to 230 ms, and of 10 changes 5 to 26 ms (#107), and a device back from a long time offline sends its pushes one after another. So replies and pushes are small.
- A change sent again while its session lasts always gets the same answer. One from an ended session can arrive later and is applied as new. Nothing is lost: an edit loses to anything newer, and creating something that exists is refused, though the device then says it could not be saved.
- An action applied in part leaves things half done, such as a task taken out of a note with its sticker still on the note's page (#151). Refusing it whole leaves every device as it was.
- After a restore, devices hold rows numbered higher than the household's, which they would keep over the restored ones, and cursors past its latest change. Starting over replaces them; only unsent changes exist nowhere else.

**Rejected:**
- A log of every change, replayed to catch up: it keeps history, but grows forever, and a new device replays all of it.
- The change that arrives last wins: a late offline edit overwrites newer ones.
- A sign-in that ends the browser's previous session: a tab open as the first member still connects with the new cookie.
- Separate messages to pull ink: a second pull loop on every device.
- New ink sent only to devices the live lane says are on the page: it ties ink to presence.
- A connection following the page it pulled last (#256): weeks and months showed others' writing only when shown again, and an offline iPad could write over ink it never received.
- A connection following every page it pulls (#256): a week's 8 pages and a month's 43 fit in the connection's attachment, but the iPad's 50 kept pages do not, so the list would need a new table, written on every catch-up, or be lost when the household sleeps.
- A `Pull` field asking for all new ink (#256): a second way to follow ink, to save a trickle of data.
- Applying an action's changes one by one, with devices repairing what a refused change left: every action would need its own repair.
- The household moving a task's sticker when it moves the task: it fixes stickers only, not other actions.
- Remembering changes longer than 90 days: more storage for every change, and no length covers a change kept until its member signs in again.
