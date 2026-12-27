# How does Foyer keep Google Calendar in step?
Decided in #1032, #1033, #1047, #1130, #1143, #1289, #1511 and #1513

**Applies when:** changing what goes to Google or comes back from it, asking Google for access, sharing, moving or archiving things with a time, or showing someone's other calendars.

**Answer:**
- **Foyer holds the household's things, and Google shows them.** Each person who turns Google Calendar on, with the account they sign in with, gets one calendar called Foyer in it. It holds everything with a time that they can see: shared spaces, their own, their Inbox, and their Habits. Something with only a date doesn't go in, unless it had a time when it did, and bills never do.
- **A shared thing has a copy in each connected person's calendar.** Its title, time, repeat and description are the same in all of them, and a change to one reaches Foyer and the others. A series is one event with its rule. Sharing, moving and archiving add or take away the copies of those who start or stop seeing it.
- **What Google keeps for itself:** places, guests, reminders and colours stay in the copy they were added to. Foyer doesn't read them, and its writes leave them alone.
- **Google's description** belongs to the item. Everyone who sees the item reads it, over the document, and nobody can change it in Foyer. The document itself never goes to Google.
- **What's done in Google comes back:**
  - Something new lands in that person's Inbox. A series that continues another, as "This and all later ones" makes, goes beside it.
  - A habit stays one, and goes on with the series that continues its own, taking its dates, and its name if that changed too. The earlier dates stay in that calendar as they were. Foyer remembers their event, so a change to it, or deleting it, changes nothing in Foyer.
  - Deleting an event deletes it for everyone, but deleting that of a task or a habit only clears its date and its repeat. In an archived space, neither changes anything in Foyer.
  - Deleting the whole Foyer calendar turns Google Calendar off for that person, and changes nothing in Foyer.
  - When something changed in both places, each of title, description and time takes the change made last.
- **Turning it on** asks for every permission at once: to make a calendar of its own (`calendar.app.created`), and to read the others (`calendar.calendarlist.readonly` and `calendar.events.readonly`). Coming events and tasks go in, and past events, but not past tasks. **Turning it off** deletes the Foyer calendar and ends Foyer's access.
- **Archiving a space** takes its coming things out of Google and leaves its past ones. Restoring it puts them back as new events, so what was added to them there is lost. The app says so when something of theirs would be.
- **A person's other calendars** are only to read, and only for them. They turn on the ones to see, which show in the week, in a day and in Today. The month leaves them out unless the person turns on **Show them in the month**, one switch for all of them, kept in the household.
- **When something is wrong,** the switch stays on and Settings says so: when Google stops letting Foyer in, which the menu says too, until the person connects again, and while Google won't make their calendar, which Foyer goes on trying.
- **After a restore of the household, Google is right about events,** as `how-is-the-households-data-backed-up.md` says.
- **Someone who leaves the household** keeps their Foyer calendar as it was, and Foyer's access to it ends.
- **A preview that holds a copy of the household can't use it,** since it would write to the household's own calendars.

**Why:**
- A Google calendar is shared whole, so one for the household would show everyone's own things to everyone. One for each person holds just what they can see, and nobody has to share a calendar by hand.
- An event is an item like any other, with its document, ticks and space, so Google can't be where it lives.
- With one description for each item, everyone reads the same words.
- Deleting the Foyer calendar is a clear way to say it isn't wanted there.
- Nobody sees a habit as two things, and a second one would start counting from nothing. Its earlier dates are of no use to it, since a habit is never late.
- A day of the month has room for only a few names. A busy work calendar took them all, and left the household's own things behind "+3 more".

**Rejected:**
- One calendar for each space: someone's account holds each shared one, and shares it by hand.
- A description for each person's copy: what one person adds there would stay unseen by the others.
- Making a deleted Foyer calendar again: it would undo what the person asked for.
- Asking to read other calendars only once someone opens the list: Settings says how many there are as soon as it's on.
- Telling a habit's earlier event by its id alone: once the habit has no date, nothing would say that Foyer knew it, and its old dates would land in the Inbox.
- Marking that event in Google: the earlier dates are to stay as they were.
- Whether the month shows them, kept on each device or for each calendar: every device would have to be set, or every calendar would need two switches.
