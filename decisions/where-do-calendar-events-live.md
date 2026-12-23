# Where do calendar events live?
Decided in #13, #25, #26, #56, #60, #72, #155, #163, #165, #230, #329, #732 and #772

**Holds only for today's app.** It's replaced in the new one, which has one Foyer calendar in each person's own Google account instead of one for each space (`how-does-the-new-app-keep-google-calendar-in-step.md`).

**Applies when:** showing, creating, moving or storing events, reading repeating events, keeping events in step with Google, archiving or restoring a space, asking Google for access, showing a member's other calendars, or handling a member who leaves the household.

**Answer:**
- **Google Calendar is the source of truth.** Every event in Foyer is a Google Calendar event. An event created in Foyer, or a task turned into one, is created in Google, and every change is written back. An event's document, the lines and items under it, and its stickers live in Foyer, and nothing under an event is written to Google. An event under another is an event of its own there.
- **Foyer writes only to the calendars it creates,** one for each space except Inboxes, with Google's `calendar.app.created` permission. It reads a member's other calendars only when they choose to show them, for them alone (below).
  - Each member connects their own Google account, the one they sign in with. Foyer refuses any other account.
  - A personal space's calendar is in its owner's account.
  - A shared space's calendar is in its creator's account if they connected Google, otherwise in the account of the member who connected first. If nobody connected yet, the next member who connects holds every shared space that has no calendar.
  - The holder never changes, because the permission cannot move a calendar to another account, except when the holder leaves the household (below).
  - The holder shares a shared space's calendar with the household in Google Calendar's own settings, which the permission cannot change. Foyer reminds them.
  - Inboxes have no calendar: a captured event goes to a space with one.
  - A calendar has its space's name, such as "Foyer · Groceries", and is renamed with it. It takes the time zone of the device its holder connected from. A space made before its holder connects gets its calendar when they do.
- **What members see,** set only by the household and sent through sync:
  - Members who see a space see its calendar's holder (`Space.calendar_member_id`) and state (`calendar_state`): `none` until it exists, `syncing`, or `paused` when the holder's access stopped working or they disconnected.
  - Each member alone receives their own connection (`GoogleConnection`): `connected`, or `needs_reconnecting` when Google stops accepting the access. A member who never connected, or disconnected, has none.
  - A new connection resumes the member's paused calendars. A disconnect revokes Foyer's access at Google, and leaves the calendars and events there.
  - **When revoking fails,** because Google can't be reached or answers with an error, the household keeps the refresh token in `google_revocations` and tries again in later runs, waiting twice as long each time, from a minute up to an hour. Once Google revokes it, or answers that it's no longer valid, the household forgets it. Revoking one token at Google ends all the access its account gave Foyer, a newer connection's included. So when the member has connected again meanwhile, which the household learns by asking Google whose the old token is, it forgets the old token without revoking it, and their next disconnect ends both.
- **Connecting is a call** (`foyer.calendar.v1.CalendarService`), not a change through sync, as it is outside the household's data.
- **What the household keeps for Google,** never sent to devices:
  - `google_connections`, one row per member: the refresh token, the permissions granted, the state, the time zone, when they connected, and the current access token.
  - `space_calendars`, one row per space: the holder, Google's calendar id, the name and time zone Google has, the sync token, and when it was last read or found deleted.
  - `google_events`, one row per event in Google, occurrences included: the calendar's and the event's Google ids, the etag, and the fields as Google last had them.
  - `google_series`, one row per repeating series: the calendar's and the series' Google ids, the `series_id` its occurrences share, and how far ahead occurrences are made.
  - `google_revocations`, one row per token whose revocation failed: the refresh token, how many tries failed, and when to try next. It's used for nothing but revoking, and copies leave it out (`how-is-the-households-data-backed-up.md`).
- **Fields:** Foyer keeps an event's title, description and time (`what-is-an-item.md`). It leaves all else in Google, such as location, guests, reminders and colour, and its writes change only the fields it keeps. So a field added later needs no migration: reading Google again fills it in.
  - A title that Google leaves blank is "(No title)".
  - The description shows as the opening paragraph of the event's document, above its lines and items, and is still the field Google reads and writes.
  - A description is plain text. HTML from Google is read as text: line breaks, paragraphs and list items on lines of their own, each link's address after its text when they differ, other tags dropped, entities decoded. A description without tags stays as it is.
- **Sync with Google,** done by the household with each holder's access:
  - **Reads:** with Google's sync tokens, when a device connects, every minute while a device is connected, and every 15 minutes otherwise. If Google drops a sync token, the household reads the whole calendar again, and deletes the events that are gone.
  - **New or deleted in Google:** a new event becomes a Foyer event, with an id the household makes, no `created_by` (shown as added in Google Calendar) and Google's time as `created_at`. A deleted event is deleted in Foyer, with its stickers and lines, and its children move up.
  - **Moved in Google** between Foyer calendars: the event moves to that calendar's space, as a move in Foyer does, and keeps its id, stickers, children and lines, unless a later move in Foyer wins. Google reports a move as a delete and a create, in either order, so the household asks Google whether an event that left a Foyer calendar is in another before it deletes it.
  - **Written to Google:** after each committed change, with all the fields Foyer keeps, retried with a longer wait each time until it works. A description unchanged in Foyer since it was read is left as Google has it, so it keeps its formatting.
  - **Moved in Foyer:** the event moves to the new space's calendar. Within one account, Google's move keeps the Google id. Across accounts, the household creates it in the new calendar and deletes it from the old one, with a new Google id. The Foyer id never changes.
  - **Conflicts:** the change made last wins, field by field (`how-do-devices-stay-in-sync.md`). Google gives one time for a whole event, `updated`, which a change read from Google uses for each field that changed there. Writes name the version they change. If Google's changed since, the household reads it, settles, and writes again.
  - **Refused for good:** if Google refuses a change as invalid, the household takes Google's version back into Foyer, as a change made then. If Google refuses to create an event, the household deletes it in Foyer.
  - **Paused spaces:** changes save in Foyer and go to Google when the holder connects again, settled as any conflict.
  - **A calendar deleted in Google** is made again in the same account, and the space's events are written back into it.
  - **Archived spaces** (`what-is-a-space-and-who-can-see-it.md`): the household stops reading and writing the calendar, which stays in Google. It does not make, rename or remake it, or make occurrences, and writes wait. A restore reads it again and settles, as for a paused space. An event Foyer knew in an archived or paused space's calendar that Google reports in another Foyer calendar is taken as moved, without asking Google. An event moved into an archived space's calendar is followed there.
  - **Call budget:** one run of the household makes at most 40 calls to Google, token refreshes included, within the free plan's 50 calls to other hosts. In order: revoke departed members' access, then the access whose revocation failed before, make or rename calendars, the writes waiting longest, the calendars due a read (longest unread first), then series' occurrences. The rest waits for the next run, which starts at once.
- **Repeating events stay Google's.** People make them, and change whole series, in Google Calendar. In Foyer, each occurrence is an event of its own, with its own stickers on its own day.
  - **Occurrences:** the household makes an event for each occurrence Google lists for a series, from the start of last month to 18 months ahead (both at midnight UTC), moving the window on one day at a time. Nothing in Foyer works out repeat rules. Each occurrence has its series' `series_id` (`what-is-an-item.md`) and its own row in `google_events`. Past occurrences stay. A series read for the first time starts from the start of last month.
  - **One occurrence changed in Foyer:** a change of title, description or time, or a delete, applies to that occurrence only, written as a change to that instance, as Google Calendar's "This event" does. Moving an occurrence, or an item holding one, to another space is refused: "A repeating event moves with its series, in Google Calendar."
  - **Changes in Google** to a series or an occurrence (rule, time, title, end, delete, or a move to another Foyer calendar) are read back like any change. Occurrences are added, changed, moved or deleted to match, keeping their ids, stickers, children and lines where they still exist. Google gives every occurrence a new id when the series' time changes, so an occurrence Google no longer lists becomes the one it lists for the same series and day. A deleted occurrence's children move up and its lines are deleted, as for any deleted event.
  - **Calls:** a series' occurrences are listed again when the series or an occurrence changes in Google, and once a day for the next day, one or two calls each, within the run's budget.
  - A calendar deleted in Google, or taken over from a departed member, loses its series' occurrences: Foyer cannot write series back.
- **A member's other calendars,** such as work, a team's fixtures or someone else's shifts, subscribed to in Google Calendar or not, are time they plan around, never Foyer's events:
  - **Choosing:** from Other calendars in the account menu, a member lists the calendars in their Google account, Foyer's own left out, and picks those to show (`ListGoogleCalendars`, `ShowGoogleCalendar`, `HideGoogleCalendar`, calls of `CalendarService`). Listing first asks for two more permissions, `calendar.calendarlist.readonly` and `calendar.events.readonly`, added to the member's connection with `include_granted_scopes`. Foyer never asks for them when connecting otherwise.
  - **What the household keeps:** `other_calendars`, one row per calendar a member shows: the member, Google's calendar id, its name, whether Google shows only when its owner is busy, and when it was last read. `other_events`, one row per event, occurrences included: the calendar, Google's event id, the title, and the dates of an all-day event or the moments of one with times. Nothing else of the event is read or kept.
  - **What the member sees,** they alone, through sync: each of their calendars (`OtherCalendar`) and its events (`OtherEvent`). They are shaded on the Calendar's day and week, under the household's stickers and ink, with their title and, where there's room, their time, and the month counts them among each day's events. They can't be moved, opened, changed, ticked or written on. An event the calendar shows only as busy, or a private one with no title, is "Busy". Cancelled events, and those the member declined, are left out.
  - **Reads:** every 5 minutes while a device is connected and every hour otherwise, after Foyer's own calendars and series within the run's call budget. Each read lists the calendar's events from the start of last month to 18 months ahead, occurrences each on its own, and adds, changes and deletes rows to match.
  - **Stopping:** hiding a calendar forgets it and its events. A calendar gone from Google is forgotten too. While Google stops accepting the member's access, their events stay as they were. Disconnecting, or connecting again without the two permissions, forgets all of the member's other calendars.
- **A member who leaves the allowlist** (`what-is-a-household-and-who-can-join-it.md`):
  - The household treats them as disconnected: it revokes Foyer's access, forgets their connection and pauses their calendars, which stay in their Google account.
  - It checks members with a connection or a calendar against the allowlist at the start of each run and at each sign-in. A missing, malformed or empty allowlist makes nobody leave, as a departure cannot be undone.
  - Their personal spaces stay paused. If they come back, they connect again, which resumes them.
  - Their shared spaces are taken over: the household makes a new calendar, "Foyer · <space name>", in the account of the remaining member who connected first, in that member's time zone, and writes the events into it, as for a calendar deleted in Google. Events keep their Foyer ids, stickers, children and lines, and get new Google ids. An event whose start falls on another day in the new time zone takes that day. Members see the new holder, whom Foyer reminds to share the calendar. The old calendar stays in the departed member's account as a copy.
  - If no remaining member has connected, the space waits for the next one, as a space that never had a calendar. An archived shared space is taken over when it is restored.


**Why:**
- Google Calendar is complete, and people keep using it outside Foyer. Events of Foyer's own, or series edited in Foyer, would slowly build a second one.
- An event for each occurrence lets everything built for events work for occurrences, and leaves repeat rules to Google.
- Foyer keeps only the fields it shows. People edit the rest in Google, and their formatting stays there.
- Plain-text descriptions are the same kind of text everywhere in Foyer.
- An event's description is what other calendars show, so it stays the field Google sees; what people plan under an event is Foyer's, and keeping it out of Google leaves the event as people made it there.
- Settling field by field keeps edits made in Foyer and in Google to different fields.
- Saving a paused space's changes, and remaking a deleted calendar, keeps what people did, without a stopped space.
- One calendar for each space makes Google's sharing match Foyer's spaces, so a personal event stays private in Google too.
- Writing only to Foyer's calendars keeps the rest of a person's account out of its reach. Reading their other calendars only when they choose, for them alone, keeps them private from the household.
- People plan their time around what they can't change from Foyer, such as work or fixtures. Painting it on the paper, not as stickers, shows that it's taken without making it something to manage.
- Reading the whole window each time keeps no sync state for calendars Foyer only reads, and keeps the household's copy matching Google within a read.
- The sign-in account stores nothing new about people.
- Showing every member a calendar's holder and state tells them why a shared space stopped updating, and whose access to fix.
- Revoking a departed member's access stops Foyer from using an account the household no longer trusts. Taking over their shared spaces stops one departure from stopping a space for good.
- People are told their access is revoked. Keeping a token only to revoke it later keeps that true when Google can't be reached at the moment.

**Rejected:**
- A series as one item, expanded on each device: every device would expand rules identically in each calendar's time zone, and compute calendar stickers that are stored rows today.
- Formatted descriptions from Google's HTML: this changes what a description is in Foyer.
- Refusing changes to a paused space's events.
- Deleting a space's events, or pausing it, when Google deletes its calendar.
- Any Google account the person picks: a second account to store for each member.
- Waiting for a shared space's creator to connect: their space might never hold events.
- Showing each member only their own connection: a shared space would stop updating without a reason.
- Events that exist only in Foyer: a second calendar to keep in step.
- Keeping a departed member's access, which goes on using their account without telling anyone, or leaving their shared spaces paused for good.
- Only logging a failed revocation, or telling the person it failed and how to remove Foyer's access in their Google account: the access would stay valid at Google after they were told it was revoked, or the work would be left to them.
- One Foyer calendar for the household: every personal event shows to everyone in Google.
- Never seeing a person's other calendars: members had no way to plan around time taken elsewhere.
- Their other calendars as stickers, or as the household's events: they'd look like something to move, tick or open, and every member would see them.
- Reading feeds such as Outlook's or a club's by their own address: Google Calendar already subscribes to them, so one permission covers them all.
- Keeping other calendars once the member disconnects: their events would go stale with nobody reading them.
- Read and write access to all of a person's calendars, which Foyer does not need.
- One shared "hub" Google account: personal calendars do not fit it.
