# How do tasks work?
Decided in #23, #59, #574, #1032, #1036 and #1511

**Applies when:** ticking or unticking a task, working out whether one is done or when it's next due, or ticking anything else.

**Answer:**
- **A task is an item someone marked as one.** It needs no date.
- **Every tick is a row of its own,** `Tick {id, item_id, occurrence, done_by, done_at}`, for one occurrence: a repeating task's date, or empty for one that doesn't repeat. A task is done when its current occurrence has a tick, so one that stops repeating is open, whatever was ticked before.
- **Anyone who sees a task can tick or untick it,** whoever ticked it. A second tick of the same occurrence does nothing. Between a tick and an untick, the one made last wins.
- **Ticking never moves a task in its document.** A space can hide its done tasks (`what-is-a-space-and-who-can-see-it.md`), and Today keeps them until the day ends (`how-do-today-and-the-calendar-work.md`).
- **A task that repeats moves on when it's ticked,** keeping its time. The device sends its today, and the household works out the next date.
  - A late one skips what was missed: a weekly task due two Tuesdays ago and ticked today moves to the next Tuesday after today, and only today's tick is recorded.
  - Each rule's `repeat_from` says where the next date is counted from, as Todoist's "every" and "every!" do: the schedule, so Tuesday bins stay on Tuesdays, or the day of the tick, so plants are watered 3 days after the last watering.
  - Unticking brings the date back, unless someone changed it since.
- **A tick on a task inside something that repeats** is for the outer thing's date, so it opens again when that moves on.
- **A habit takes ticks without being a task,** one for each day it was done, which never move its date (`how-do-habits-work.md`).
- **A bill paid by hand** is a repeating task (`how-does-the-budget-work.md`).

**Why:**
- A done task staying in its place shows what the household got done, and nobody's tick takes a row away from someone else.
- One way of ticking for every task keeps the history of what got done, and works for those that repeat.
- Anyone can untick, as anyone can edit what's in a space they see.
- Some chores follow the calendar, others the last time they were done. One missed for weeks should be ready for its next day, not the days already gone.

**Rejected:**
- Ticked tasks disappearing from every page, or as soon as they're ticked.
- When and by whom a task was done, on the task itself: a second way of ticking for tasks that repeat.
- Only the person who ticked a task unticking it.
- Every rule counting from the schedule, or every rule from the tick.
- Moving a late task one date at a time: each missed one needs a tick.
- A list of every space's tasks: Today and the calendar gather those with a date, and the rest belong to their space.
