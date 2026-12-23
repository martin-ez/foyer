# How does the new app keep Google Calendar in step?
Decided in #1032, #1033, #1047, #1100 and #1143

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
- **A person's other calendars** are only to read, and only theirs. They turn on the ones to see. The household stores those and their events, and asks Google for the names of the rest each time.
- **When Google stops letting Foyer in,** the switch stays on, what changes waits, and Settings and the menu say so until the person connects again.
- **While Google won't make someone's Foyer calendar,** the switch stays on and Settings says so, from the first refused try until the calendar is there. The menu doesn't, since there's nothing for the person to do. Foyer keeps trying, less and less often, down to once an hour. Their other calendars still show.
- **Someone who leaves the household** keeps their Foyer calendar as it was, and Foyer's access to it ends.
- **It's off for a household until the switch's last step turns it on,** and until then the household sees nothing of it. That step takes each person's access and chosen other calendars from today's app, so nobody connects again.
  - **Today's events are copied, not moved.** The calendars today's app made stay as they were until their owners delete them, so events show twice in Google. The copies don't have the guests, places and reminders added there.
  - **Going back to today's app** deletes the Foyer calendars, and today's app goes on with its own. Until today's app is removed, turning it off in the new app ends the access of both.

**Why:**
- A Google calendar is shared whole, so one for the household would show everyone's own things to everyone. One for each person holds just what they can see, and nobody has to share a calendar by hand or hold the household's.
- An event is an item like any other in the new app, with its document, ticks and space, so Google can't be where it lives.
- One description for each item means everyone reads the same words, and Foyer never has to say whose they are.
- Copying leaves today's calendars whole to go back to, with what people added to them in Google. Google also refuses to move an event with Foyer's permission.
- Deleting the Foyer calendar is a clear way to say it isn't wanted there. Making it again would undo that.

**Rejected:**
- **One calendar for each space,** as today: someone's account holds each shared one, and shares it by hand.
- **A description for each person's copy:** what one person adds there would stay unseen by the others.
- **Moving today's events into the Foyer calendars,** which would keep their guests, places and reminders: Google refuses it with Foyer's permission.
- **Making a deleted Foyer calendar again,** as today's app does: places, guests and reminders added there would be lost all the same.
- **Asking to read other calendars only once someone opens the list:** Settings says how many there are as soon as it's on.
