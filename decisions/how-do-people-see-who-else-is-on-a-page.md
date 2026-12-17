# How do people see who else is on a page?
Decided in #15, #51, #58, #341 and #769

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
- **The live lane** carries this over the sync connection (`how-do-devices-stay-in-sync.md`), as Protocol Buffers messages in `foyer.sync.v1`, in `live.proto`. The household keeps it in memory with each connection, which survives the household sleeping, and never stores it. After a restart, devices send `Enter` again when they reconnect.
- **A device sends:**
  - `Enter {page_id, list_space_id}`: on opening a page or a space's list, on returning from the background, and on reconnecting. Either may be empty, and each `Enter` replaces the last, so a device is on a page and in a list at once where it shows both, as an iPad shows a space's list beside its notebook. It is in a space's list while it shows the list, or a task's or event's document in that space.
  - `Leave {}`: on leaving both, or going to the background.
  - `Point {x, y}`: only while the household says someone else is on the page, and only while the pointer moves, at most 4 a second, the latest position last.
  - `Lock {line_id}` and `Unlock {line_id}`: the line of typed text its person is writing in, as `how-is-typed-text-stored.md` says.
  - `Typing {line_id, text, caret}`: what its person types in that line and where their caret is, only while someone else is there, as `how-is-typed-text-stored.md` says.
- **The household sends:**
  - `Here {page_id | list_space_id, members[]}`: the other members on the page or in the list, to every device there, whenever someone enters or leaves. Each member is listed once, on a page with their last position from whichever of their devices pointed last, or none. A device never receives its own member.
  - `Pointed {member_id, x, y}`: a `Point` passed on to the other members' devices on the page. Positions sent faster than 4 a second are dropped.
  - `LiveLimit {}`: the day's limit is reached. Sent to every device then, and to any device that enters, points or types while it holds.
  - `Locks {page_id | list_space_id, lines[]}`: who is writing in which lines the page or list shows, and `Typed {member_id, line_id, text, caret}`: a `Typing` passed on, as `how-is-typed-text-stored.md` says.
- **Who receives it:** only members who can see the page or the space (`what-is-a-space-and-who-can-see-it.md`), even before anything is on it. A device that enters a page or list its member cannot see is not there, and nobody is told. Nobody learns that someone is somewhere they cannot see.
- **Lost connections:** a device not heard from for a minute, by a message or the "ping" keep-alive, is taken off its page, the others get a new `Here`, and its connection is closed, so a device still there reconnects and enters again.
- **Daily limit:** every position and every `Typing` a device sends counts. At 33,333, a third of the free plan's 100,000 daily requests, the household stops passing them on and leaves positions out of `Here` until midnight UTC, and devices stop sending them. `Enter`, `Leave` and locks keep working. Only the day's count is stored, so the limit holds while the household sleeps.

Not built yet: following the hovering Pencil, #126.

**Why:**
- Presence is the first taste of Foyer's multiplayer feel, before live sticker drags (#38) and live strokes (#43), so it shows where people are, not only that they are there.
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
