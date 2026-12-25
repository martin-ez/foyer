# How do devices stay in sync with the household?
Decided in #14, #151, #220, #268, #1032 and #1038

**Applies when:** storing, changing or deleting anything devices hold, adding a kind of change or row, making one action send several changes, deciding which devices receive something, or changing how devices connect, catch up or send changes.

**Answer:** the household's store is one Durable Object, `Documents`. Devices keep a copy of what their member sees (`what-do-devices-keep-offline.md`).
- **The household keeps the current version of each row,** with `seq`, the number of its last change in the household's one sequence. No history is kept.
- **Devices send changes,** such as `ItemSetTitle`, each with an id of their own (`what-does-an-id-look-like.md`). The household remembers what became of each for 90 days, so a change sent again gets the same answer and has no other effect.
- **The change made last wins, by the device's clock,** value by value.
  - Each change carries `at`, when the person made it, and the household keeps that with the change's id for each value it sets. Equal times go to the larger id. Changes to different values never conflict.
  - An `at` later than the household's clock counts as the household's time, so a fast clock can't win forever.
- **Who receives what:** each row belongs to the household, to a space or to one member, and goes to every member, to those who see the space, or to that one. Nobody learns what changed in spaces they can't see. What moves out of a member's sight reaches them as gone, and comes back if it moves back.
- **Catching up:** a device pulls from its cursor, and gets the current version of each row changed since, about 500 at a time, never splitting one change's rows. It can pull one space alone, for one that was shared since. While it's connected, it receives every change it can see as it's made, its own included.
- **A change the household can't apply is refused,** such as one in an archived space, with a reason in one sentence, which the app shows as it undoes the change. A change that loses a conflict isn't refused: it has no effect.
- **The changes of one action stand or fall together.** They share an `action_id`. If one is refused, all are, and the device undoes the action whole and says so once.
- **Late words are kept** (`how-do-people-write-together.md`). A change to a line or a title can carry `was`, the words it replaces, and `kept_as_id`, the id of a line to keep it in. When it still says `was`, the change applies, whatever the clocks say. When it doesn't, or another device holds the line, the words go in the line `kept_as_id` names, or are refused when there's none. Without `was`, the change made last wins.
- **A change can wait for someone to leave a line,** such as deleting it. The household answers `held` and remembers nothing, for that change and what builds on it, and the device sends it again once the line is free. A program is refused instead, and told who is writing.
- **The connection** is a WebSocket at `/new/sync`, carrying the session as calls do, with the messages in `sync.proto`.
  - `Welcome` names the session's member first. A device that holds another member's data, such as a tab left open while someone else signed in, stops without sending anything, and the first member's unsent changes stay kept for them.
  - It also carries the household's `generation`. When that changed, as after a restore (`how-is-the-households-data-backed-up.md`), the device starts its copy over and sends its waiting changes again.
  - After any drop, the device connects again, waiting up to 30 seconds between tries, catches up and sends its unsent changes again. A connection lasts a day at most, so that its session is checked again.
  - When a session ends, the household closes its connections, and the device stops until someone signs in.
- **When a daily limit of the free plan is reached,** the household closes connections, and changes wait on each device as when it's offline, until midnight UTC.

**Why:**
- Catching up grows with what exists, not with everything ever done, and a new device downloads the household as it is now.
- An edit made offline on Monday and sent on Wednesday doesn't overwrite one made on Tuesday.
- Connections drop in bursts with no fault on the server, as at every deploy, so every device must connect again and catch up from its cursor.
- A browser's tabs share one session cookie. Without the member in `Welcome`, a tab open as one member would mix in another's rows, and send its changes under their name.
- The free plan tolerates more than 10 ms of CPU only now and then, so replies and pushes are small.
- An action applied in part leaves things half done.
- After a restore, devices hold rows and cursors newer than the household's. Starting over replaces them, and only unsent changes exist nowhere else.

**Rejected:**
- A log of every change, replayed to catch up: it grows forever, and a new device replays all of it.
- The change that arrives last winning: a late offline edit overwrites newer ones.
- A sign-in that ends the browser's previous session: a tab open as the first member still connects with the new cookie.
- Applying an action's changes one by one, with devices repairing what a refused one left: every action would need its own repair.
- Remembering changes for longer than 90 days: more storage for each, and no length covers a change kept until its member signs in again. One that's sent after that is applied as new, which loses nothing.
