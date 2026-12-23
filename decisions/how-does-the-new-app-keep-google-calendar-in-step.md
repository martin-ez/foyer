# How does the new app keep Google Calendar in step?
Decided in #1032, #1033 and #1047

**Holds only for the new app.** `where-do-calendar-events-live.md` says how today's app does it.

**Applies when:** changing what goes to Google or comes back from it, asking Google for access, sharing, moving or archiving things with a time, or showing someone's other calendars.

**Answer:**
- **Foyer holds the household's things, and Google shows them.** Each person who turns Google Calendar on, with the Google account they sign in with, gets one calendar called Foyer in it. It holds everything with a time that they can see: shared spaces, their own, and their Inbox. Something with only a date doesn't go in, unless it had a time when it did: taking the time off makes it all-day there. Bills never go in.
- **A shared thing has a copy in each connected person's calendar.** Its title, time, repeat and description are the same in all of them, and a change to one reaches Foyer and the others. A series is one event with its rule. Sharing, moving and archiving add or take away the copies of those who start or stop seeing it.
- **What Google keeps for itself:** places, guests, reminders and colours stay in the copy they were added to. Foyer doesn't read them, and its writes leave them alone.
- **Google's description** belongs to the item, and everyone who sees the item reads it, over the document and only to read. The last change in anyone's Google wins. The document itself never goes to Google.
- **What's done in Google:**
  - Something new lands in that person's Inbox. A series that continues another, as "This and all later ones" makes, goes beside it.
  - Deleting an event deletes it for everyone. Deleting a task's event only clears its date.
  - Deleting the whole Foyer calendar turns Google Calendar off for that person, and changes nothing in Foyer.
  - When something changed in both places, each of title, description and time takes the change made last.
- **Turning it on** asks for every permission at once: `calendar.app.created` for the Foyer calendar, and `calendar.calendarlist.readonly` and `calendar.events.readonly` for the other calendars. Coming events and tasks go in, and past events, but not past tasks. **Turning it off** deletes the Foyer calendar from the account and ends Foyer's access.
- **Archiving a space** takes its coming things out of Google and leaves its past ones. Restoring it puts them back as new events, so what was added to them there is lost. The app says so to whoever archives it, when their own Google Calendar is on.
- **A person's other calendars** are only to read, and only theirs. They turn on the ones to see. The household stores those and their events, and asks Google for the names of the rest each time. #1111 shows them on a phone's calendar, and #1049 on wider screens.
- **When Google stops letting Foyer in,** the switch stays on, what changes waits, and Settings and the menu say so until the person connects again.
- **Someone who leaves the household** keeps their Foyer calendar as it was, and Foyer's access to it ends.
- **It's off for every household** until #1100 turns it on as the switch's last step. A household that can't turn it on sees nothing of it.

**Why:**
- A Google calendar is shared whole, so one for the household would show everyone's own things to everyone. One for each person holds just what they can see, and nobody has to share a calendar by hand or hold the household's.
- An event is an item like any other in the new app, with its document, ticks and space, so Google can't be where it lives.
- One description for each item means everyone reads the same words, and Foyer never has to say whose they are.
- Deleting the Foyer calendar is a clear way to say it isn't wanted there. Making it again would undo that.

**Rejected:**
- **One calendar for each space,** as today: someone's account holds each shared one, and shares it by hand.
- **A description for each person's copy:** what one person adds there would stay unseen by the others.
- **Making a deleted Foyer calendar again,** as today's app does: places, guests and reminders added there would be lost all the same.
- **Asking to read other calendars only once someone opens the list:** Settings says how many there are as soon as it's on.
