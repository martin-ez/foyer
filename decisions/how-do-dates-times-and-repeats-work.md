# How do dates, times and repeats work?
Decided in #24, #59, #1032, #1033, #1037, #1040, #1274, #1399, #1400 and #1489

**Applies when:** storing, sending, showing or asking for a day, a time or a repeat, changing one date of something that repeats, or working out what "today" is.

**Answer:**
- **When something is, is stored as written:** a day, such as `2026-12-22`, or a day and a time, such as `2026-12-22T19:00`, for its start, and for its end if it has one. 7 pm is 7 pm wherever someone is.
- **A time zone** is stored beside it only for a time that's fixed in one place, such as a meeting from Google, by its name, such as `Europe/Madrid`. Each device shows that at its own local time. What people set in Foyer has none, and what has one keeps it when someone moves it or changes its time.
- **"Today" is the device's,** from its own clock and zone. The household has no time zone of its own.
- **Moments,** such as when a task was ticked, are milliseconds since 1970 in storage and timestamps in the contracts.
- **In the app, a date is given in the date panel,** or by hand on the calendar (`how-do-today-and-the-calendar-work.md`). The panel is the same everywhere, and takes the keyboard's place when that's on the screen. What's picked is kept at once. Foyer never reads a date or a place out of what someone types.
  - A day is picked on a month, and a time and how long it lasts on wheels, in steps of 5 minutes. With a mouse, times can also be typed, to the minute.
  - A repeat is one of a few ready-made choices that follow from the date, or made in **Custom,** which says the rule in words with its next dates. A rule the panel can't make, such as one from Google, is said in words and stays until another is picked.
- **Anything with a date can repeat,** and stays one item, with an iCalendar RRULE, such as `FREQ=WEEKLY;BYDAY=TU`.
  - It comes daily, weekly, monthly or yearly, each every N, and ends never, after a day or after a number of dates. The household refuses a rule Foyer can't count, a rule on something without a date other than a Budget's, and taking the date off something that repeats.
  - **On the 29th, 30th or 31st,** a repeat made in Foyer uses a shorter month's last day, with a rule such as `BYMONTHDAY=28,29,30,31;BYSETPOS=-1`, since Google skips the month for `BYMONTHDAY=31`. A series made in Google keeps Google's rule, and skips it.
  - **It moves on** by the clock, once the last day of a date is over, or for a task, when it's ticked (`how-do-tasks-work.md`). The tasks inside it open again when it does.
- **A time given to something that repeats without one goes to all its dates,** in the date panel, by hand on the calendar and from programs. So does what the panel sets about that time until it closes, such as how long it lasts. Once they have a time, changing it for one date changes that date alone, as moving it does.
- **One date of something that repeats** can change without the others. The app moves or skips one date (`how-do-today-and-the-calendar-work.md`). The rest is for programs and Google Calendar.
  - **Moved, skipped or put back,** it's a row, `Occurrence {item_id, occurrence, when, skipped}`, named by the day the rule falls on. The change to it made last wins.
  - **Renamed or written in,** it becomes an item of its own, which keeps the item it's from in `series_id` and its day in `occurrence`. The series skips that day, and the item can't repeat. It outlives the series.
  - **Changing "this and all later ones"** ends the series the day before and starts another item from that date.

**Why:**
- Most household plans, such as bins on Tuesday or dinner at 7 pm, mean the same wherever the device is. Only what's fixed in the world needs a zone, and someone who travels sees their own today.
- One way to give a date is learned once. In the keyboard's place, the line stays in sight, and typed dates are slower than a tap and easy to get wrong.
- Google Calendar uses RRULEs, so Foyer has one way to describe repeats. What's set for the 31st should still happen in shorter months.
- Most things repeat in one of a few ways, which stay one tap away. The next dates show a wrong custom rule before it matters.
- As one item, a chore that repeats keeps lists short.
- A chore that's given a time, such as bins at 20:00, is at that time every week. With the time on one date only, the others had none, and Google Calendar, which takes a series by its own time, showed none of them.
- Moving and skipping are what one date needs most. Renaming one date in the app would make every page opened from the calendar ask whether it's for that date or for all of them.

**Rejected:**
- One time zone for the household, or an event's start and end as moments: 7 pm would move with whoever travels.
- Days typed as text, such as 2026-11-17.
- The system's own time picker: it opens over the line, and can't say how long something lasts.
- An item for each date: lists fill with copies.
- Foyer's own fields for repeats: a second way to describe them, next to Google's.
- A first time for one date only, with a message that offers it to them all: the message is easy to miss (#1489).
- Changing the later ones, or renaming one date, in the app: rarer, and both can be done in Google Calendar.
