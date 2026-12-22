# What does a sticker's position mean?
Decided in #10, #27, #28, #60, #148, #152, #320, #333, #345, #434, #436, #528, #558, #724, #770, #772, #825 and #955

**Holds only for today's app.** It's replaced in the new one, which has no stickers (`how-is-foyer-being-rebuilt-around-documents.md`).

**Applies when:** placing, moving or laying out stickers on any page, or drawing the calendar's days, weeks and months.

**Answer:**
- **Every sticker has a fixed spot on its page,** the same for everyone. Each kind of page adds its own placing rules, set in `@foyer/shared` and shared by the devices and the household.
- **A task whose checkbox lies under another sticker opens when its edge is tapped,** on any page, where it can be read and ticked, whether it was stepped aside or dragged under. A task whose checkbox shows ticks from it.
- **On free pages** (a note's pages), position means nothing: a sticker is placed by hand.
  - When an item is put under another, or stuck on a page with Stick something here, its device places its sticker at the next free spot on that page: at the left margin, below the lowest sticker, typed text or ink it holds, and on a note's first page below its title. On a full page it takes the lowest spot, 16 points right of each sticker already there it would cover, as overlapping calendar stickers step aside, as far as the page's width allows; past that it lies on the last there. Stickers already placed stay where they are. Ink the device has not pulled can still be covered.
  - When an item is deleted with children its device did not move, such as ones added offline elsewhere, the household moves them up to its parent and places their stickers there by the same rules, in the same change, so no device has to repair a missing sticker. It places them below the lowest sticker only, since it lays out no text and reads no ink. Children moved up to the top of the space go to the end of its list, with no sticker.
  - An item put or moved up under one whose first page already holds its sticker, such as a reference stuck there, keeps that sticker as its place, where it is, and gets no other. Taking the item out removes it, as it removes any place, since nothing records which stickers were stuck by hand.
  - When the item's parent's first page gets a second sticker of it anyway, as when two devices out of touch each stick it there or put it under the parent, the household keeps the one placed earliest, by `placed_at` and then id, and removes the others in the same change. Devices receive the removal like any other.
- **On calendar pages,** stickers are only on day pages, where height means time. Weeks and months draw their days from the day pages (`what-is-a-page.md`).
- **What gets a calendar sticker:** every event, on each of its days, and every task with a date and a time.
  - A task gets its sticker when it gets a time, loses it when its time or date is cleared, and moves with them. An untimed task is on no calendar page; the list beside the day holds all its tasks.
  - An event's days are those it covers in its calendar's time zone (`how-are-dates-and-times-stored.md`), up to a year from its first. Each occurrence of a repeating event is an event of its own.
  - A ticked task keeps its sticker, shown done. Ticking a repeating task leaves its sticker on the day ticked, done for that occurrence, and places one on its next date; unticking removes that one.
- **The day page's left column,** 270 points wide and marked by a faint red line, holds everything Foyer places on the day. The rest is room to write.
  - **The head** holds the date and two slots for all-day events, those over several days first, then by first day. A third and later one pile on the second slot, and the head and the month's square say how many more. An event with times is in the head of each later day it lasts into.
  - **The timeline** runs from 07:00 to 22:00. A sticker's top edge is at its time (a task's, or an event's start), 20 points from the page's left edge. A height becomes a time by where it falls between the first and last hours, snapped to 15 minutes; earlier and later times sit at the ends.
  - **An event's sticker runs down to its end,** never shorter than a sticker elsewhere. Members who see the event draw it from start to end in their own time zone. The household stores the length as the sticker's `height` (`what-is-a-sticker.md`), so members who cannot see the event draw the same block, which shows only that something takes that time.
  - **Overlapping stickers step aside:** each goes 16 points right of each earlier one it overlaps, and lies on top, as far as the column allows, so each can be seen and tapped at its edge. A task's sticker is a sticker's height; an event's runs to its end. Stickers starting together go in the order of their items' ids.
- **Moving by hand** happens on a day page, up and down, and on a week, across its days' columns too. On the timeline, a task takes the time it is dropped at, and an event starts then and keeps its length; an all-day event dropped there lasts an hour, as in Google Calendar. In the head, an event becomes all-day, and a task loses its time and its sticker.
  - **Dropped on another day,** the column nearest its middle on a week, it asks first, such as "Move “Bins out” to Thursday 3?", saying when the item is now. Put it back glides the sticker back to its place; Move it moves the item to that day, at the time or in the head it was dropped in, by the rules above, and an all-day event keeps how many days it lasts. Nothing changes until it's answered.
- **Weeks and months:** a week shows its seven day pages' left columns side by side, stickers where they are. A month's square shows its date and first two all-day events, or on a phone, where they are too small to read, the shape of the first. A month also shows, muted, the neighbouring months' days in its weeks. Stickers on both can be tapped and ticked; a month's can't be moved. Each square counts its day's tasks and events from the items the device sees, so hidden ones are not counted, and nothing is stored.
- **Adding from a day:** on a day's page, a finger's double tap on the paper sticks a blank sticker there, as on a notebook page (`how-is-a-notebook-page-written-on.md`), and a tap on its empty paper does nothing. On a week, tapping an empty spot of a day's column opens a panel. Either offers a new task, a new event, or one of the member's undated open tasks, for that day: at the time tapped on a day's timeline or a week's column, all day in a day's head. The week's panel asks for a new item's space, starting on the last one picked from the calendar, which each device keeps unsynced; the blank sticker puts it in that space without asking. Events go only in spaces with a Google calendar, the blank sticker's in the first one when the last picked has none.
- **Who places calendar stickers:** the device that gives an item a date or a time, or changes them, places, moves or removes its stickers, and moves those that step aside, in the same push, so they show at once, offline too. It lays out by its own clock, and moves only stickers of items it sees. After each push, deletion and change from Google, the household lays out again every day page that held or holds a changed item's sticker, in its calendars' time zones, so a change that lost a conflict ends up right.

**Why:**
- Moving a sticker should feel like rescheduling in a paper planner, where how far down something is says when, and which column says which day.
- A slip of the hand across a week's narrow columns would change a date for everyone, in Google Calendar too, so another day is asked about first, while a time on the same day isn't.
- Fixed spots keep the page identical for everyone, so shared scribbles stay beside the sticker they are about.
- On free pages, where nothing hangs on height, a new sticker goes below the writing so it doesn't hide what someone wrote, and people drag it beside what it is about.
- On a full page, stepping aside keeps every sticker placed there in sight and in reach, rather than hidden under the next.
- A task is ticked only where its title can be read, so a tap on a covered sticker's edge never ticks a task whose title is hidden.
- An item has one place on its parent's first page (`what-is-a-sticker.md`). A second sticker there would show it twice, and neither could be taken off, since the household refuses taking a task's place off its parent's page. The household settles it as the changes arrive, so nobody has to notice or tidy anything, and no message changes.
- Weeks and months show the day pages themselves, so every board shows every dated item and the scribbles beside it, with no copies.
- Rules keep height meaning time, and stepping aside keeps everything at the same time in sight and in reach.
- Positions are stored, not drawn from items, because members who cannot see an item never receive it, yet see its hidden sticker in place.
- Devices place stickers so a date set offline shows at once. The household checks afterwards, since only it knows how conflicts settled and an event's day in its calendar's time zone.

**Rejected:**
- On free pages, placing below stickers only, which covered what was typed or written (#558).
- On a full page, each sticker taking the lowest spot, on top of the last one there, which covered that sticker's tick so it couldn't be ticked (#825).
- Tasks always 20 points from the edge, so tasks at the same time hid each other; or a count on the top one, which gave tapping a new meaning (#434).
- A covered task's edge ticking it, though its title is hidden; or tasks stepping further aside than events, so their checkbox and time show, which fits only two side by side in a column (#528).
- A sticker on every calendar page for each item, in the next free spot of its day's box around the ink, moved freely and onto another day after a question, with untimed tasks in a strip at the top of the day page and long events on their first day only (#148): the copies disagreed, a month's square could not hold a busy day, and placing around ink weakened height as time.
- Drawing an event's other days, or its length, from the event alone: members who cannot see it never receive it.
- Stickers arranged for each person: scribbles end up beside the wrong sticker.
- Calendar stickers on week and day pages only.
- New tasks from a day always going to the Inbox, or to a household default space, which nothing stores.
