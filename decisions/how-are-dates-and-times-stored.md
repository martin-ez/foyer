# How are dates and times stored?
Decided in #24, #26, #1032, #1036 and #1037

**Applies when:** storing, sending or showing a date, a time of day or a moment, or working out what "today" is.

**Answer:**
- **Dates** are ISO 8601 dates with no time zone, such as `2026-11-16`.
- **Times of day** are ISO 8601 local times with no offset, such as `19:00`, so 7 pm means 7 pm wherever someone is.
- **Moments,** such as the start and end of an event with times, are instants: milliseconds since 1970 in storage, timestamps in the contracts. Each device shows them in its own time zone.
- **The household stores no time zone of its own.** Each device works out "today", and the day a moment falls on, from its own clock and zone.
- **An event's day is the exception:** the household stores as its `date` the day it starts in its Google calendar's time zone (for an all-day event, its first day), so every device shows it on the same day. A calendar takes the zone of the device its holder connected from (`where-do-calendar-events-live.md`).
- **Features the server runs at a local time,** such as reminders, take the zone of the device that set them up.

Not built yet: reminders, #35.

**In the new app** (`how-is-foyer-being-rebuilt-around-documents.md`):
- **When an item is** is stored as written: a day, such as `2026-12-22`, or a day and a time, such as `2026-12-22T19:00`, for its start and for its end if it has one. Something can start on a day and end at a time.
- **A time zone** is stored beside it only for a time that's fixed in one place, such as a call with someone abroad, by its name, such as `Europe/Madrid`. Without one, 7 pm is 7 pm wherever someone is. What Foyer sets has none; an event from Google with its own zone keeps it, and each device shows it at its own local time.
- **Something that repeats** stores its first date, and each of the others is at the same time on the clock in the same zone, through a clock change too.
- **Moments** are only when something was done, such as a tick.

**Why:**
- A travelling member sees their own "today", and events at their local times.
- Most household plans, such as bins on Tuesday or dinner at 7 pm, mean the same wherever the device is, so they have no zone. Only moments fixed in the world, such as a meeting from Google Calendar, need one.
- An event's sticker must be on the same day page for everyone, and its calendar's zone is where the household lives its days.

**Rejected:**
- One time zone for every device, stored in the household or set as a Worker variable.
- An event's day from each device's zone: devices in different zones would show a late event on different days.
