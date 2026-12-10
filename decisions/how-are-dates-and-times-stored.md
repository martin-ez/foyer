# How are dates and times stored?
Decided in #24 and #26

**Applies when:** storing, sending or showing a date, a time of day or a moment, or working out what "today" is.

**Answer:**
- **Dates** are ISO 8601 dates with no time zone, such as `2026-11-16`.
- **Times of day** are ISO 8601 local times with no offset, such as `19:00`, so 7 pm means 7 pm wherever someone is.
- **Moments,** such as the start and end of an event with times, are instants: milliseconds since 1970 in storage, timestamps in the contracts. Each device shows them in its own time zone.
- **The household stores no time zone of its own.** Each device works out "today", and the day a moment falls on, from its own clock and zone.
- **An event's day is the exception:** the household stores as its `date` the day it starts in its Google calendar's time zone (for an all-day event, its first day), so every device shows it on the same day. A calendar takes the zone of the device its holder connected from (`where-do-calendar-events-live.md`).
- **Features the server runs at a local time,** such as reminders, take the zone of the device that set them up.

Not built yet: reminders, #35.

**Why:**
- A travelling member sees their own "today", and events at their local times.
- Most household plans, such as bins on Tuesday or dinner at 7 pm, mean the same wherever the device is, so they have no zone. Only moments fixed in the world, such as a meeting from Google Calendar, need one.
- An event's sticker must be on the same day page for everyone, and its calendar's zone is where the household lives its days.

**Rejected:**
- One time zone for every device, stored in the household or set as a Worker variable.
- An event's day from each device's zone: devices in different zones would show a late event on different days.
