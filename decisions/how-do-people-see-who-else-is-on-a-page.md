# How do people see who else is on a page?
Decided in #15, #38, #51, #58, #341, #769, #913 and #1038

**Applies when:** showing who else is on a page or in a space's list, or where they point, changing how a person is shown live, or sending anything short-lived between devices that is not stored, such as presence, text locks, live sticker drags or live strokes.

**Answer:**
- **Who is shown:** the other members on your page, and in the space's list you are in, there without where they point. Nothing shows where people are elsewhere, and you never see yourself, even from your other devices.
- **Markers:** a person is a marker with their first initial, in their colour.
  - Members take six colours in the order they joined: the first member the first colour, and a seventh starts again. The order comes from the members' ids, UUIDs version 7 that sort by joining, and members who leave stay in it (`what-is-a-household-and-who-can-join-it.md`), so nothing is stored or sent and no colour ever shifts. The iPad and the web share the code, so changing it changes everyone's colour.
  - The same colour fills the member's chip wherever they are named, and draws their ticks.
- **Where:** where they point, with a finger, the Pencil or a mouse, in page coordinates (`what-is-a-page.md`), so the marker stays on the same spot of paper at any zoom.
  - It glides to each new position; positions arrive up to 4 times a second. When they stop, it stays where they last pointed.
  - Before they point, it waits at the page's top edge beside anyone else who has not pointed, and it returns there once the day's limit for positions is reached.
  - It goes at once when they leave the page or put the app in the background, and about a minute after a dropped connection.
- **A sticker someone carries** lifts on the others' devices, as it does for them, and glides with their marker from where they took it: on a day's page only up and down, on a week across its days' columns too, and on a note's page wherever they carry it. It settles where their move puts it, after the question for another day, and glides back to its place if they let it go where it was, put it back or leave; once let go, it waits a moment where it was let go for its move to arrive. Someone who can't see the item sees its hidden sticker move the same way. Anyone else can still take it, and the move made last wins. Past the day's limit, others see only the move.
- **The live lane** carries this over the sync connection (`how-do-devices-stay-in-sync.md`), as Protocol Buffers messages in `foyer.sync.v1`, in `live.proto`. The household keeps it in memory with each connection, which survives the household sleeping, and never stores it. After a restart, devices send `Enter` again when they reconnect.
- **A device sends:**
  - `Enter {page_id, list_space_id}`: on opening a page or a space's list, on returning from the background, and on reconnecting. Either may be empty, and each `Enter` replaces the last, so a device is on a page and in a list at once where it shows both, as an iPad shows a space's list beside its notebook. It is in a space's list while it shows the list, or a task's, event's or budget item's document in that space.
  - `Leave {}`: on leaving both, or going to the background.
  - `Point {x, y, sticker_id}`: only while the household says someone else is on the page, and only while the pointer moves, at most 4 a second, the latest position last. `sticker_id` names the sticker its person carries: sent where they take it and as it moves, and left out once more where they let it go. Neither where they take it nor where they let it go is replaced by a later position.
  - `Lock {line_id}` and `Unlock {line_id}`: the line of typed text its person is writing in, as `how-is-typed-text-stored.md` says.
  - `Typing {line_id, text, caret}`: what its person types in that line and where their caret is, only while someone else is there, as `how-is-typed-text-stored.md` says.
  - **In a budget draft,** neither of the last two: a device with a draft open in the Budget space (`how-does-the-budget-work.md`) still enters the Budget's list, but sends no `Lock`, `Unlock` or `Typing` for what its person writes there or in a budget item's document, and shows no locks or typing from others. Its edits reach the others as the draft's changes once saved. On the plan, the Budget's list is like any space's list.
- **The household sends:**
  - `Here {page_id | list_space_id, members[]}`: the other members on the page or in the list, to every device there, whenever someone enters or leaves. Each member is listed once, on a page with their last position from whichever of their devices pointed last, or none. A device never receives its own member.
  - `Pointed {member_id, x, y, sticker_id}`: a `Point` passed on to the other members' devices on the page. Positions sent faster than 4 a second are dropped, and a `sticker_id` that isn't an id is left out.
  - `LiveLimit {}`: the day's limit is reached. Sent to every device then, and to any device that enters, points or types while it holds.
  - `Locks {page_id | list_space_id, lines[]}`: who is writing in which lines the page or list shows, and `Typed {member_id, line_id, text, caret}`: a `Typing` passed on, as `how-is-typed-text-stored.md` says.
- **Who receives it:** only members who can see the page or the space (`what-is-a-space-and-who-can-see-it.md`), even before anything is on it. A device that enters a page or list its member cannot see is not there, and nobody is told. Nobody learns that someone is somewhere they cannot see.
- **Lost connections:** a device not heard from for a minute, by a message or the "ping" keep-alive, is taken off its page, the others get a new `Here`, and its connection is closed, so a device still there reconnects and enters again.
- **Daily limit:** every position and every `Typing` a device sends counts. At 33,333, a third of the free plan's 100,000 daily requests, the household stops passing them on and leaves positions out of `Here` until midnight UTC, and devices stop sending them. `Enter`, `Leave` and locks keep working. Only the day's count is stored, so the limit holds while the household sleeps.

Not built yet: following the hovering Pencil, #126.

**In the new app** (`how-is-foyer-being-rebuilt-around-documents.md`), there are no pages, so nobody is shown for reading, only for writing:
- **Devices hear who is writing in which line,** as `Holds {lines[]}`, the whole list each time it changes, and what they type there, as `Typed {line_id, member_id, text, caret}`, wherever they are in the app. How a line is held is in `how-is-typed-text-stored.md`.
- **Only devices whose member sees the line** are told, the writer's own other devices included.
- **A device sends** `Hold {line_id}`, `Typing {line_id, text, caret}`, at most 4 a second, and `LetGo {}`. It sends `Typing` only while someone could see it: `Company {others, own}` says whether other members or other devices of its own are connected.
- **Every `Hold` and `Typing` counts** towards the same 33,333 a day. Past it, `LiveLimit {}` tells every device, words show once they're saved, and holding goes on.
- The household keeps all of this with the connections, never stored, but for the day's count, in `live_updates`.

**Why:**
- Presence is the first taste of Foyer's multiplayer feel, before live sticker drags (#38) and live strokes (#43), so it shows where people are, not only that they are there.
- A draft is laid over the plan on each device that opens it, and the live lane knows only the space, so a lock or typing sent from a draft would show on the plan's line on others' devices, and the other way round. Leaving drafts off the lane needs nothing new sent, and a draft's changes still reach the others once saved.
- Someone carrying a sticker is already pointing, so riding on `Point` shows the drag for no request beyond the positions they send anyway. Carried from where it was taken, the sticker keeps the same spot under their marker on every device, whatever the zoom, with only its id sent.
- An initial and a colour worked out from ids need no stored field or setting. Colours in joining order give each member of a household of up to six their own, which a colour from each id alone cannot promise.
- Page coordinates point at the same thing on every device, whatever the zoom.
- Each message a device sends is one request against the free plan's 100,000 a day, shared with the preview; messages from the household, and keep-alives the runtime answers, are free (#4). At 4 positions a second, two people moving on one page for an hour use about 29% of a day; ten minutes a day, about 5%.
- A device alone on a page, or with a still pointer, sends nothing, so requests are spent only when someone can see them.
- 4 positions a second, with gliding markers, looks live within the budget (#58). Typing shares the budget at the same rate: someone typing for ten minutes a day with someone else watching uses about 2,400, under 3% of a day.
- The household can keep listing a dead connection after a drop (#4), so presence depends on hearing from each device, not on its connection looking open. Waiting a minute keeps short drops from making people flicker.
- State kept with the connection survives the household sleeping; storing it would cost a write for something stale within a second.

**Rejected:**
- A strip of who is in Foyer and where: more to design and show.
- Google profile photos: a photo address stored for each member.
- A colour each member picks: a stored field and a setting. It can come later as an optional field.
- A colour from each id alone: two members could get the same or nearly the same colour.
- Markers only along the page's edge: cheaper, but they do not show where people are.
- Fading a marker when someone stops moving.
- 10 positions a second, too costly; or one, which makes markers jump (#58).
- Counting open connections, which overstates presence after drops (#4).
- Storing who is on which page, or where they point.
- Keeping the day's count only in memory, lost whenever the household sleeps.
- Messages of their own for a drag, such as `Drag {sticker_id, x, y}` and `Drop {}`: requests beside the positions for what the pointer already says (#38).
- Faster drags, such as 10 positions a second: too costly, as for markers (#38).
- Keeping a sticker from others while someone carries it: a lock for something that lasts a second, which the move made last already settles (#38).
- A sticker that jumps when its move arrives, with only the marker moving meanwhile (#38).
- Saying in the new app who has a document open (#1038): it costs messages each time someone opens one, to show that nothing is happening.
- Passing locks and typing only between devices in the same budget draft: `Enter` would need the draft's id (#913).
