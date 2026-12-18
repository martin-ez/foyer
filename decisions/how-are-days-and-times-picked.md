# How are days and times picked?
Decided in #585, #915 and #916

**Applies when:** the app asks for a day or a time anywhere: in the capture, in a task's or an event's details, when turning a task into an event, when sticking a new event on a page, or when adding an event to a day.

**Answer:**
- **A day** is picked on Foyer's own month, the same everywhere: past days lighter, today ringed, a dot for each thing on a day, turned by a swipe or the arrows, out to the year by its name or a pinch, and back with Today. `how-does-capture-work.md` says how the capture opens it.
- **A time** is the system's own picker: the browser's time field on the web, where a phone shows its wheel, and the system's compact picker on the iPad, from `@react-native-community/datetimepicker`.
- No day or time is typed as text anywhere.
- **A task:** under the month are Time, Repeat and Clear, as in the capture. In a task's details, what's picked is saved with Save, with its title, and choosing a repeat moves the day to the rule's first.
- **An event:** a tap on a day moves it and keeps its length. Under the month are its start, its end and All day. The end follows the start, and an end that isn't after the start is on the next day, unless the event already lasts into a later day, which it keeps.
- **An event's last day:** in its details, when turning a task into an event, and when sticking a new event on a page, a button under the month says it, such as "Until Mon 14". It opens a second month titled Last day, with a link back to the first, as Repeat opens its list. Days before the first day can't be picked, and picking one goes back to the first month. All day there keeps the event's days. The capture picks one day only.
- **Adding an event to a day** on the week takes its day from where it was tapped, and its start and end from the system's picker.

**Why:**
- One way to pick a day is learned once. Typed dates are slower than a tap, easy to get wrong and blind to what's on each day, and they made the details unlike the capture.
- A last day is rare, mostly for trips, so it sits behind a button rather than changing what a tap on the month means: a tap keeps meaning "this day instead" everywhere.

**Rejected:**
- Days and times typed as text, such as 2026-11-17 and 19:00, in the details and questions (#915, #916).
- Starts and Ends rows that each open the month under them, as the iPhone's Calendar does: unlike the capture's one month with the times under it.
- Drawing an event's days as a span on the month, with a tap on a later day setting its last (#617): a tap would mean two things, and the boards would need to show a span.
