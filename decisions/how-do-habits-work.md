# How do habits work?
Decided in #1511, #1512, #1513 and #1564

**Applies when:** storing, ticking, dating, deleting or showing a habit, counting how long one was kept up, changing the quilt, or giving Habits something else to hold.

**Answer:**
- **A habit is something a person would like to do often,** such as reading. It's an item like any other (`what-is-an-item.md`), with a document, an icon and dates, and with a colour of its own, one of the eight that spaces have.
- **It lives in its person's Habits,** a private space that each member has one of, made as they join (`what-is-a-space-and-who-can-see-it.md`). Everything directly in Habits is a habit, never a task, and nothing else is one. No habit can move out, nor another item in. What's written on a habit's page moves freely.
- **The first is the same for everyone:** the daily puzzle, which solving any of its games ticks (`how-does-the-daily-puzzle-work.md`). Unlike the others, it can't be changed, ticked by hand or deleted.
- **A day it was done is a tick** (`how-do-tasks-work.md`), with that day as its `occurrence`, whether or not the habit has a date. Any day up to today can be ticked or unticked, and nothing about a missed day is stored.
- **What's kept up is worked out from the ticks alone,** by one rule in `@foyer/shared` for the app and for programs, and never stored:
  - **Days in a row, and weeks in a row** with at least one day done. One missed day, or week, is let go, and two in a row end the count. Today and this week never count as missed.
  - **Its number** is the higher of the two. It shows from 2, with "days" or "weeks" beside it. Nothing calls it a streak, or says that one ended.
  - **Its colour** deepens a step for each day in a row, up to 12, and pales a little for each one missed.
- **The quilt is its history:** a square for each day of a year, and a column for each week from Monday, with a piece for each habit done that day, in the order they were made. The habits that were deleted keep their pieces.
- **A date is a choice.** A habit with one is also in Today and on the calendar, where its ring ticks that same day. It's never late: once a day passes, it's on its next one. Ticking doesn't move its date, and leaving out a planned day doesn't change the count. When it's changed in Google from one of its dates on, it stays one habit, with the new dates and all its days (`how-does-foyer-keep-google-calendar-in-step.md`).
- **Deleting a habit ends it,** as `HabitSetEnded` stores: it leaves the list, Today, the calendar and Search, its date is cleared, and what's on its page is deleted. Its name, icon, colour and ticks stay for the quilt. Its page, opened from a day it was done, can start it again or remove its days too, which deletes it as any item. One that was never ticked is deleted that way from the start.

**Why:**
- It's there to celebrate what someone did. A task that turns late or a count that says it was broken makes one missed day a reason to stop.
- Being an item, a habit gets dates, documents, links, search and Google Calendar without anything built twice. In a space that only its person sees, the rule for who sees what stays the same.
- Worked out from the ticks, a count mends itself once a forgotten day is ticked, and two devices can't disagree.
- An item that's deleted is erased with its ticks after 30 days, which would tear its days out of the quilt.

**Rejected:**
- A repeating task for each habit: it turns late when a day is missed.
- A switch on any item that makes it a habit: it could be in a shared space, so keeping it private would need rules of its own.
- A record apart from items: dates, icons, documents and links would have to be built again.
- Storing how long a habit was kept up: devices that were offline could disagree.
- Sharing a habit, or Habits.
- A calendar of each habit's days, in place of the quilt.
