# How do tasks work?
Decided in #10, #21, #23, #27, #28, #59, #330, #331, #333, #334, #431, #574, #575, #610, #753, #760, #876, #884, #1037 and #1043

**Applies when:** ticking, repeating, listing or ordering tasks, or building Today. Capture is in `how-does-capture-work.md`; turning a task into a note or an event is in `what-is-an-item.md`.

**Answer:**
- **Dates and times:** a task needs no date. A dated task can also have a time of day, with no duration, which puts it on its day page's timeline (`what-does-a-stickers-position-mean.md`). An untimed task has no calendar sticker. Moving a task to another date, or ticking it to its next one, keeps its time.
- **Lists:** a space shows its tasks as a list, the Inbox too, with each task's children after it (`can-items-hold-other-items.md`). A space's list also holds lines of text between them (`what-does-a-spaces-list-hold.md`). Spaces have no pages, so no task has a sticker for its space.
- **Order:** a list is in the order people put it in, stored as each item's and line's `position` (`what-is-an-item.md`). New items go at the end, as do items moved to another space or parent. Holding a row and dragging it, or a screen reader's Move up and Move down, changes only the moved item's position, unless two beside it share one. A row held and let go on the tray of spaces outside a card, or off its list, goes back to its place, with nothing changed. Equal positions, from two devices adding offline, sort by id.
- **Today** lists tasks dated today or earlier: overdue first, then timed tasks, earliest first, then the rest. Ties go by space, in the order of the cards, then by each space's list order. "Today" is the device's date.
  - It shows open tasks only. A task ticked while Today is open, there or on another device, stays in place, crossed out, until the person leaves Today; unticking it restores it. Each device works this out alone, with nothing stored or synced.
- **Ticks:** every tick adds a completion. A task is done when it has a completion for its current occurrence: a repeating task's date, or empty for one that does not repeat. So a task that stops repeating is open, whatever was ticked before.
  - The `completions` table holds `id` (a UUID version 7 made by the ticking device), `item_id`, `occurrence` (the date completed, empty for a task that does not repeat), `done_at` (by the device's clock) and `done_by`.
  - `TaskTick {completion_id, item_id, occurrence, next_date}` adds a completion, and does nothing if the occurrence has one. `TaskUntick {item_id, occurrence}` removes it, leaving a tombstone. Between a tick and an untick of the same occurrence, the one made last wins.
  - Anyone who sees a task can tick or untick it, whoever ticked it.
  - Devices receive `Completion {id, item_id, occurrence, done_at, done_by}`. Completions belong to their task's space: they reach the same members, move with the task and are deleted with it.
  - A ticked task stays in its space's list, in its place, crossed out: ticking only adds the tick and the line through its title, and never moves it in the list. In a space that hides its done tasks (`what-is-a-space-and-who-can-see-it.md`), it stays while the person looks, so a slip can be unticked, and folds away once they leave the list or leave it untouched for a few seconds.
  - A repeating task ticked while its space's list is open, there or on another device, stays crossed out on the day ticked until the person leaves the list, as on Today. Then it shows open on its next date; unticking it in the meantime restores it. Each device works this out alone, with nothing stored or synced.
- **Repeats:** a repeating task is one task with a rule, as in Todoist. Ticking it completes that occurrence and moves the task to its next date.
  - **The rule** is an iCalendar RRULE, as Google Calendar uses, such as `FREQ=WEEKLY;BYDAY=TU`. Foyer accepts what its pickers offer, each every N up to 999: daily; weekly on chosen days; monthly on a day of the month (counted from the end when negative), on two days of the month, such as `BYMONTHDAY=1,15`, or on a weekday's place in the month, such as `BYDAY=-1FR`; yearly on a day and month. The household refuses anything else, and stores a rule as `formatRepeat` in `@foyer/shared` writes it. A part the rule leaves out comes from the task's date, and a month or year without the rule's day is skipped, as in iCalendar.
  - **The next date** follows each rule's `repeat_from`, as Todoist's "every" and "every!": with `schedule`, it is the rule's first date after both the occurrence ticked and today, counting from the occurrence, so Tuesday bins stay on Tuesdays; with `completion`, it counts from the day of the tick, so plants are watered 3 days after the last watering. A `completion` rule counts only days, weeks, months or years.
  - **Ticking an overdue task skips what was missed:** a weekly task due two Tuesdays ago and ticked today moves to the next Tuesday after today, and only today's tick is recorded. The device works out the next date, since "today" is its own.
  - **A repeating task always has a date,** its next occurrence. The household refuses clearing it, and a rule on an undated task, so a device setting a rule on one sends the rule's first date from today in the same push.
  - `ItemSetRepeat {item_id, repeat, repeat_from}` sets the rule and `repeat_from` together, or stops repeating when empty.
  - On a repeating task, `TaskTick`'s occurrence is the task's date. The household records the completion and sets the date to `next_date` at the tick's time, so it settles with other date changes. `TaskUntick` removes the completion, and puts the date back to the occurrence if the tick moved it and nothing has changed it since.
  - Its stickers are in `what-does-a-stickers-position-mean.md`.
- **Bills paid by hand** tick, untick and repeat as repeating tasks do, and show on Today and the calendar's days as they do; a budget item paid automatically can't be ticked, and shows on neither (`how-does-the-budget-work.md`).

**In the new app** (`how-is-foyer-being-rebuilt-around-documents.md`), where anything with a date can repeat:
- **The rule** can also end, after a day, as in `UNTIL=20261231`, or after a number of dates, as in `COUNT=10`.
- **On the 29th, 30th or 31st,** a repeat made in Foyer uses a shorter month's last day. That's a rule of its own, such as `BYMONTHDAY=28,29,30,31;BYSETPOS=-1`, because Google skips the month for `BYMONTHDAY=31`. A series made in Google keeps Google's rule, and skips it. Not built yet: the same in the Budget, #1087.
- **A task moves on when it's ticked,** and a late one skips what was missed.
- **Anything else moves on by the clock,** once the last day of a date is over.
- **The tasks inside something that repeats** open again when it moves on: a tick on one is for the outer thing's date.
- **One date can be moved or skipped** without changing the others, or put back. Renaming it or writing in it makes it an item of its own (`what-is-an-item.md`).
- **Changing "this and all later ones"** ends the series the day before and starts another item from that date.
- **Today** lists late tasks first, with their date in red, then what starts today at a time, then the rest by space, tasks before what isn't one. Something lasting several days is there on each of them, saying which it is, such as "Day 2 of 5".
- **A task done today stays in its place on Today,** crossed out, until the day ends, on every device.

**Why:**
- Finished work staying in its list is satisfying, and visible progress is part of designing Foyer like a game whose goal is an organised household.
- Repeating chores are needed to replace Todoist. One task moving forward keeps lists short, and completions keep the history of what got done, for every task alike.
- RRULEs are what Google Calendar uses, so Foyer has one way to describe repeats.
- What's set for the 31st should happen in shorter months too. A series made in Google has to fall on the same days in both apps.
- Some chores follow the calendar, others the last time they were done.
- A chore missed for weeks should be ready for its next day, not the days already gone.
- Anyone can untick, as anyone can edit what is in a space they see.
- Today and the Calendar's days gather every space's dated tasks, and undated ones belong to their space, so no list of every space's tasks is needed.
- Keeping ticked tasks in place, on Today and in a space's list, stops rows moving under a finger, shows what was done, and allows undoing a mistaken tick; a tick from another device must not move the list either. Lists keep the order people gave them. A repeating task that opened again on its next date at once would show nothing done, and ticking would look different on Today and in a space's list.
- In the new app a done task stays on Today all day, so the list shows what the household got done, and nobody's tick takes a row away from someone else.
- Timed tasks first puts the next fixed thing, such as bins out at 19:00, near the top.
- Nothing can work out the order people want, so it is stored. A position for each item means moves on two devices rarely clash.

**Rejected:**
- A duration on tasks, showing them as blocks like events; or no times on tasks.
- Ticked tasks disappearing from every space's list, or as soon as they're ticked.
- `done_at` and `done_by` on the task: two ways of ticking once tasks repeat.
- Only the person who ticked a task unticking it.
- A list of every space's tasks, with ticked ones behind a "Show done" toggle kept on each device (#431): Today and the Calendar cover dated tasks, and the design has no place for it.
- A separate task for each occurrence: lists fill with copies.
- Foyer's own repeat fields: a second way to describe repeats next to Google's.
- Every rule following the schedule, or every rule counting from the tick.
- Moving an overdue task one occurrence at a time, so each missed one needs a tick.
- Ordering by date, then creation time: it stores nothing, but nobody can arrange their list.
- Taking a task off Today as soon as it is ticked: the rows under it move.
- In a space's list, a repeating task showing only its next date once ticked, or drawing the tick and then fading back open after a moment (#610).
