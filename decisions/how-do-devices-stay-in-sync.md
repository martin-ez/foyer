# How do devices stay in sync with the household?
Decided in #14, #18, #21, #25, #26, #56, #107, #151, #220, #268, #1032, #1036, #1038, #1051 and #1053

**Applies when:** storing, changing or deleting anything devices hold, adding a kind of change or row, making one action send several changes, deciding which devices receive something, changing how devices connect, catch up or send changes, or changing what a device does after the household is restored. What devices store themselves is in `what-do-devices-keep-offline.md`.

**Answer:** the household's store is one Durable Object, `Documents`.
- **Rows and changes:**
  - The household stores the current version of each row, with `seq`, the number of its last change.
  - Devices send changes, such as `ItemSetTitle`, each with an id the device makes (`what-does-an-id-look-like.md`).
  - The household applies a change, then gives it the next number in its one sequence. A change that loses a conflict gets a number too; a refused change does not.
  - What's gone is one table, `gone`, which says who each row went for: everyone, one member, or everyone but one. So a row that moves out of a member's sight, such as a task moved from a shared space to an Inbox, reaches them as gone, and comes back if it moves back.
  - The household remembers what became of each change, by id, for 90 days, the life of an unused session. A change sent again gets the same answer and has no other effect.
- **Conflicts: the change made last wins, by the device's clock.**
  - Each change carries `at`, when the person made it. The household keeps that time and the change's id for each value it sets, together in the row's `set_at`.
  - A change replaces a value only if its `at` is later. Equal times go to the larger change id.
  - Changes to different values never conflict.
  - An `at` later than the household's clock counts as the household's time, so a fast clock cannot win forever.
  - The household's own changes, such as those read from Google Calendar, use the time they were made there.
- **Who receives what:** each row belongs to the household (such as members), a space, or one member (such as their Google connection). Household rows go to all members, a space's rows to the members who see it (`what-is-a-space-and-who-can-see-it.md`), and a member's rows to them alone. Nobody learns of changes in spaces they cannot see.
- **Catch-up:** on connecting, a device pulls from its cursor, `Pull {cursor}`. The reply holds the current version of each row changed after the cursor, at most 500 rows, and never splits one change's rows. The device pulls again from the reply's cursor until it is done. A pull can be for one space, `Pull {cursor, space_id}`, for a space that was shared since the device last caught up.
- **While connected,** a device receives every change it can see as soon as it is committed, its own included.
- **Refused changes:** the household refuses a change it cannot apply, such as one in an archived space, with a one-sentence reason. The device undoes and drops it, and says it could not be saved. A change that loses a conflict is not refused: it is committed with no effect, and the device receives the row as it now is.
- **Actions:** the changes a device makes for one action stand or fall together, such as something moved to a new space, which makes the space and moves it. They share an `action_id`, a UUID version 7 the device makes. Next to each other in a push, they are made together or not at all: if one is refused, each is answered as refused with that one's reason. The device undoes a refused action whole, and says so once.
- **Late words are kept, not dropped.** A change to what a line or a title says can carry `was`, the words it replaces, and `kept_as_id`, the id of a line to keep it in.
  - When it still says `was`, the change always applies, whatever the clocks say.
  - When it doesn't, or another device holds the line, the words become a line of their own: right under the line, or first inside the item whose title they were. A deleted line's go where it was, and to the end of their writer's Inbox when that document is gone or out of their sight.
  - Later changes with the same `kept_as_id` go on in that line.
  - Without `kept_as_id`, as from an agent, the change is refused instead. Without `was`, the one made last wins, as for every other value.
- **A change can wait for someone to leave a line:** deleting it, or what it's in, turning it into an item, and replacing its words without `was`. The household answers `held`, makes nothing and remembers nothing, and answers what builds on it the same way. The device sends it again, as the same change, once the line is free.
- **The connection** is a WebSocket at `/new/sync?device=<id>`, carrying the session as calls do (`how-do-people-sign-in.md`), with `DeviceMessage`s and `HouseholdMessage`s of `foyer.documents.v1`, in `sync.proto`. The id is one each open app or tab makes for itself. A connection of the same id replaces the one before, with code 4409. The Worker checks the session before the connection reaches the household, and takes the web app's cookie only from the backend's own site.
  - `Welcome {member_id, generation}` comes first. `member_id` names the session's member: a device that holds another member's data, such as a tab left open while someone else signed in on the same browser, stops without sending anything. The first member's unsent changes stay kept for them.
  - `generation` changes when the store is replaced, as by a restore (`how-is-the-households-data-backed-up.md`), or when devices must drop something they keep, as when the paper app's ink was erased. A device that kept another one starts its copy over and sends its waiting changes again.
  - `Updates {after, changed}` goes to every device that's connected, the one that made the change included, before its answer. A device that isn't caught up to `after` pulls instead.
  - Devices send the text "ping" every 30 seconds, which the runtime answers with "pong" at no cost in requests. A device connects again after 75 seconds without a message.
  - The same connection carries who is writing in which line (`how-do-people-see-who-else-is-on-a-page.md`).
  - When a session ends, the household closes its connections with code 4401, and the device stops connecting until someone signs in. After any other drop, the device connects again, waiting longer after each failure, up to 30 seconds, then catches up and sends its unsent changes again as the same changes.
  - After a day, the household closes a connection so that the session is checked again.
- **When a daily limit of the free plan is reached,** the household closes connections with code 4429. Changes wait on each device as offline, and it connects again at the next midnight UTC, or every five minutes within an hour after one, since limits can lift late.

**Why:**
- Catch-up grows with what exists, not with everything ever done, and a new device downloads the household as it is now. No history is stored.
- An edit made offline on Monday and synced on Wednesday does not overwrite one made on Tuesday.
- Connections drop in bursts with no fault on the server (#4), so every device must reconnect and pull from its cursor.
- A browser's tabs share one session cookie, and signing in does not end the session before it. Without the `member_id` check, a tab open as one member would connect as another, mix their rows, and send the first member's changes under the other's name (#220).
- Cloudflare tolerates going over 10 ms of CPU only now and then. Applying changes costs far more than sending them (#107), and a device back from a long time offline sends its pushes one after another. So replies and pushes are small.
- A change sent again while its session lasts always gets the same answer. One from an ended session can arrive later and is applied as new. Nothing is lost: an edit loses to anything newer, and creating something that exists is refused, though the device then says it could not be saved.
- An action applied in part leaves things half done (#151). Refusing it whole leaves every device as it was.
- After a restore, devices hold rows numbered higher than the household's, which they would keep over the restored ones, and cursors past its latest change. Starting over replaces them; only unsent changes exist nowhere else.

**Rejected:**
- A log of every change, replayed to catch up: it keeps history, but grows forever, and a new device replays all of it.
- The change that arrives last wins: a late offline edit overwrites newer ones.
- A sign-in that ends the browser's previous session: a tab open as the first member still connects with the new cookie.
- Applying an action's changes one by one, with devices repairing what a refused change left: every action would need its own repair.
- Remembering changes longer than 90 days: more storage for every change, and no length covers a change kept until its member signs in again.
