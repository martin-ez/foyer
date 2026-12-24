# How do tasks work?
Decided in #10, #21, #23, #27, #28, #59, #330, #331, #334, #574, #575, #753, #760, #876, #1032, #1036, #1037, #1043 and #1053

**Applies when:** ticking, repeating, listing or ordering tasks, repeating anything else, or changing Today.

**Answer:**
- **Dates and times:** a task needs no date. Moving a task to another date, or ticking it to its next one, keeps its time.
- **Order:** a document is in the order people put it in, stored as each line's and item's `position` (`what-is-an-item.md`). New ones go at the end. Equal positions, from two devices adding offline, sort by id.
- **Today** lists late tasks first, with their date in red, then what starts today at a time, then the rest by space, tasks before what isn't one. Something lasting several days is there on each of them, saying which it is, such as "Day 2 of 5". "Today" is the device's date.
- **A task done today stays in its place on Today,** crossed out, until the day ends, on every device.
- **Ticks:** every tick is a row of its own, `Tick {id, item_id, occurrence, done_by, done_at}`. A task is done when it has one for its current occurrence: a repeating task's date, or empty for one that doesn't repeat. So a task that stops repeating is open, whatever was ticked before.
  - A tick does nothing if the occurrence has one. Between a tick and an untick of the same occurrence, the one made last wins.
  - Anyone who sees a task can tick or untick it, whoever ticked it.
  - Ticking never moves a task in its document. A space can hide its done tasks (`what-is-a-space-and-who-can-see-it.md`).
- **Repeats:** anything with a date can repeat, and is one item with a rule, as in Todoist.
  - **The rule** is an iCalendar RRULE, as Google Calendar uses, such as `FREQ=WEEKLY;BYDAY=TU`: daily, weekly, monthly or yearly, each every N. It can end, after a day, as in `UNTIL=20261231`, or after a number of dates, as in `COUNT=10`. The household refuses a rule Foyer can't count.
  - **On the 29th, 30th or 31st,** a repeat made in Foyer uses a shorter month's last day. That's a rule of its own, such as `BYMONTHDAY=28,29,30,31;BYSETPOS=-1`, because Google skips the month for `BYMONTHDAY=31`. A series made in Google keeps Google's rule, and skips it.
  - **A task moves on when it's ticked,** and a late one skips what was missed: a weekly task due two Tuesdays ago and ticked today moves to the next Tuesday after today, and only today's tick is recorded. The device sends its today, and the household works out the next date. Unticking brings the date back unless someone changed it since.
  - **The next date** follows each rule's `repeat_from`, as Todoist's "every" and "every!": from the schedule, so Tuesday bins stay on Tuesdays, or from the day of the tick, so plants are watered 3 days after the last watering.
  - **Anything else moves on by the clock,** once the last day of a date is over.
  - **The tasks inside something that repeats** open again when it moves on: a tick on one is for the outer thing's date.
  - **One date can be moved or skipped** without changing the others, or put back. Renaming it or writing in it makes it an item of its own (`what-is-an-item.md`).
  - **Changing "this and all later ones"** ends the series the day before and starts another item from that date.
  - **What repeats always has a date.** The household refuses clearing it, and a rule on something without one.
- **Bills paid by hand** tick, untick and repeat as repeating tasks do, and show on Today and the calendar; a budget item paid automatically can't be ticked, and shows on neither (`how-does-the-budget-work.md`).

**Why:**
- Finished work staying in its list is satisfying, and visible progress is part of designing Foyer like a game whose goal is an organised household.
- Repeating chores are needed to replace Todoist. One task moving forward keeps lists short, and ticks keep the history of what got done, for every task alike.
- RRULEs are what Google Calendar uses, so Foyer has one way to describe repeats.
- What's set for the 31st should happen in shorter months too. A series made in Google has to fall on the same days in both apps.
- Some chores follow the calendar, others the last time they were done.
- A chore missed for weeks should be ready for its next day, not the days already gone.
- Anyone can untick, as anyone can edit what is in a space they see.
- Today and the calendar gather every space's dated tasks, and undated ones belong to their space, so no list of every space's tasks is needed.
- A done task stays on Today all day, so the list shows what the household got done, and nobody's tick takes a row away from someone else.
- Timed things first puts the next fixed one, such as bins out at 19:00, near the top.
- Nothing can work out the order people want, so it is stored. A position for each item means moves on two devices rarely clash.

**Rejected:**
- Ticked tasks disappearing from every space's page, or as soon as they're ticked.
- When and by whom a task was done, on the task itself: two ways of ticking once tasks repeat.
- Only the person who ticked a task unticking it.
- A list of every space's tasks, with ticked ones behind a "Show done" toggle kept on each device (#431): Today and the calendar cover dated tasks, and the design has no place for it.
- A separate task for each occurrence: lists fill with copies.
- Foyer's own repeat fields: a second way to describe repeats next to Google's.
- Every rule following the schedule, or every rule counting from the tick.
- Moving an overdue task one occurrence at a time, so each missed one needs a tick.
- Ordering by date, then creation time: it stores nothing, but nobody can arrange their list.
