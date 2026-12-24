# How are dates and times stored?
Decided in #24, #26, #1032, #1036, #1037 and #1053

**Applies when:** storing, sending or showing a date, a time of day or a moment, or working out what "today" is.

**Answer:**
- **When an item is** is stored as written: a day, such as `2026-12-22`, or a day and a time, such as `2026-12-22T19:00`, for its start and for its end if it has one. Something can start on a day and end at a time.
- **A time zone** is stored beside it only for a time that's fixed in one place, such as a call with someone abroad, by its name, such as `Europe/Madrid`. Without one, 7 pm is 7 pm wherever someone is. What Foyer sets has none; an event from Google with its own zone keeps it, and each device shows it at its own local time.
- **Something that repeats** stores its first date, and each of the others is at the same time on the clock in the same zone, through a clock change too.
- **Moments** are only when something was done, such as a tick: milliseconds since 1970 in storage, timestamps in the contracts.
- **The household stores no time zone of its own.** Each device works out "today" from its own clock and zone.

**Why:**
- A travelling member sees their own "today".
- Most household plans, such as bins on Tuesday or dinner at 7 pm, mean the same wherever the device is, so they have no zone. Only what's fixed in the world, such as a meeting from Google Calendar, needs one.

**Rejected:**
- One time zone for every device, stored in the household or set as a Worker variable.
- Storing an event's start and end as moments: 7 pm would move with whoever travels.
