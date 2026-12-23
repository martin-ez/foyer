# How are days and times picked?
Decided in #585, #915, #916, #1040 and #1043

**Applies when:** the app asks for a day or a time anywhere: in the capture, in a task's or an event's details, when turning a task into an event, when sticking a new event on a page, or when adding an event to a day; or making or moving something on the new app's calendar.

**Answer:**
- **A day** is picked on Foyer's own month, the same everywhere: past days lighter, today ringed, a dot for each thing on a day, turned by a swipe or the arrows, out to the year by its name or a pinch, and back with Today. `how-does-capture-work.md` says how the capture opens it.
- **A time** is the system's own picker: the browser's time field on the web, where a phone shows its wheel, and the system's compact picker on the iPad, from `@react-native-community/datetimepicker`.
- No day or time is typed as text anywhere.
- **A task:** under the month are Time, Repeat and Clear, as in the capture. In a task's details, what's picked is saved with Save, with its title, and choosing a repeat moves the day to the rule's first.
- **An event:** a tap on a day moves it and keeps its length. Under the month are its start, its end and All day. The end follows the start, and an end that isn't after the start is on the next day, unless the event already lasts into a later day, which it keeps.
- **An event's last day:** in its details, when turning a task into an event, and when sticking a new event on a page, a button under the month says it, such as "Until Mon 14". It opens a second month titled Last day, with a link back to the first, as Repeat opens its list. Days before the first day can't be picked, and picking one goes back to the first month. All day there keeps the event's days. The capture picks one day only.
- **Adding an event to a day** on the week takes its day from where it was tapped, and its start and end from the system's picker.

**In the new app** (`how-is-foyer-being-rebuilt-around-documents.md`), a date is given and changed in a panel that takes the keyboard's place, the same everywhere:
- **Four fields at its top,** Date, Time, Last day and Repeats, each with its value. The one being changed is open below them, and what's picked is kept at once, with nothing to save.
- **A day** is picked on a month that always says its name. A swipe to the side turns to the month before or after, and a tap on the name lists the months. Nothing on it says what else is on a day.
- **A time and how long it lasts** turn like wheels, in steps of 5 minutes. With a mouse they can also be typed, to the minute.
- **On a day of the calendar,** a tap on an hour starts something there, an hour long, to name in place. Holding something moves it in steps of 15 minutes, its lower edge changes how long it lasts, and carrying it over the screen's edge takes it to the next day. A message says where it went, with a way to undo it.
- **Moving something that repeats moves that date alone,** and the message offers to move them all.
- **Adding from Today or a day** makes a task for that day, in the person's Inbox until they pick a space.
- **Foyer never reads a date or a place out of what someone types:** words stay words, and a date is only ever given in the panel.

**Why:**
- One way to pick a day is learned once. Typed dates are slower than a tap, easy to get wrong and blind to what's on each day, and they made the details unlike the capture.
- A last day is rare, mostly for trips, so it sits behind a button rather than changing what a tap on the month means: a tap keeps meaning "this day instead" everywhere.
- In the new app a date is given while typing, with one hand on a phone. In the keyboard's place, the line stays in sight and nothing opens over it. Words needn't say when something is, since the place fills that in: adding from Today dates it today.
- Most changes to something that repeats are to one date, such as a lesson moved for a week, and moving them all is one tap away when they aren't.

**Rejected:**
- Days and times typed as text, such as 2026-11-17 and 19:00, in the details and questions (#915, #916).
- Starts and Ends rows that each open the month under them, as the iPhone's Calendar does: unlike the capture's one month with the times under it.
- Drawing an event's days as a span on the month, with a tap on a later day setting its last (#617): a tap would mean two things, and the boards would need to show a span.
