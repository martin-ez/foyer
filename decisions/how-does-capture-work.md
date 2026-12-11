# How does capture work?
Decided in #22, #157, #329, #364, #498 and #590

**Applies when:** capturing anything in the app or from an iOS Shortcut, or changing capture keys.

**Answer:**
- **In the app,** the capture button in a corner of every view opens a capture as a task, with no question first.
  - One field holds the title. It starts from the view in front: a space's view captures into that space; the Calendar on a day, today included, into the member's Inbox, dated that day; anywhere else, such as the Calendar's week or month, the Inbox or an archived space, into the Inbox, undated.
  - The space and the date show under the field as pills, each with a cross that drops it, back to the Inbox or to no date, until the capture opens again.
  - Return adds the task, says where it went and clears the field for the next. It is the same change as adding a task to a list: an `ItemCreate` with its space and date, at the end of the list, pushed through sync, so offline it waits in sync's queue.
- **Task, Note or Event,** offered above the field, switches what is being written to that kind.
  - **A note** takes the line as its title, or is untitled when the line is empty (`what-is-an-item.md`), and is made where the capture starts, undated: an `ItemCreate` of a note, whose first page is made once something is put on it. It opens on its first page in its space's notebook (`what-does-the-notebook-show.md`), as a layer in front of the view, so closing it goes back there.
  - **An event** takes the line into the event editor, from the next whole hour, for an hour. On a day the Calendar shows, other than today, it starts that day at the time the next whole hour would be today, so "Dentist" captured at 14:20 on next Tuesday's page is on Tuesday, 15:00 to 16:00; anywhere else, such as the Calendar's week or month, it starts today. From a space with a Google calendar it starts in that space; anywhere else, in the space last picked for an event, which each device keeps unsynced. Adding it says where it went and clears the editor for the next.
- **From an iOS Shortcut,** launched from a widget or the Action Button, the title goes straight to the household with a capture key, never a session: `foyer.capture.v1.CaptureService.Capture {title}`, a plain HTTP POST of JSON with `Authorization: Bearer <key>`.
  - The household makes the task as if the key's member had pushed it: an `ItemCreate` with an id it makes and its own time as `at`, at the end of their Inbox's list. Their devices receive it through sync.
  - It is refused as unauthenticated for a missing, wrong, replaced or removed key, or a member whose email has left the allowlist; as an invalid argument for a blank or too long title, with a sentence the Shortcut shows; and as resource exhausted after the key's 100th capture of the UTC day, with "This key has made 100 captures today. Replace it if you didn't make them." Refused captures do not count.
  - The Shortcuts app cannot queue, so a capture made offline is lost, and sending one twice makes two tasks.
- **Capture keys:** each member has at most one, in the `capture_keys` table: `id` (a UUID version 7), `member_id`, `token_hash` (a SHA-256 hash of the key, which is 32 random bytes, as for sessions), `created_at`, `last_used_at` (updated at most once a day), and `captures_day` with `captures`, the UTC day of its last capture and how many it made that day, stored so the limit holds while the household sleeps. A replaced key starts at zero, in a row of its own.
  - The key is shown once, when made, and never sent again. It works only for `Capture`, and does not expire. It stops when replaced or removed, or while its member's email is off the allowlist.
  - `CaptureService` calls, for a signed-in member: `MakeKey {}` returns `{key}`, replacing any key they had; `RemoveKey {}`; `GetKey {}` returns `{exists, created_at, last_used_at}`, shown in the account menu's Shortcuts entry.

**Why:**
- Capture must be as fast as Todoist's, so it opens as a task without asking what kind; sorting later, as in Getting Things Done, keeps it instant.
- A thought that is plainly a note or an event is quicker switched at once than captured as a task and turned later.
- What is captured in a space, or on a day, usually belongs there, so starting from the view saves sorting it later. The pills show where it goes and return it to the Inbox in one tap. An event captured on a day is as likely meant for that day as a task, so only its time needs fixing.
- The native app is iPad-only, and the Action Button is on the iPhone, so a Shortcut calling the household works there without Foyer open or native code. A Shortcut has no sync connection or offline queue to share.
- A Shortcut may go unused for months, so its key does not expire. It can only add tasks to its member's Inbox, so one key each is enough.
- A leaked key, from a shared Shortcut or a screenshot, could fill an Inbox with thousands of tasks before anyone notices, and each capture counts against the free plan's daily requests. 100 a day is far more than anyone captures by hand.

**Rejected:**
- An app capture that makes only tasks (#329): notes and events had to be turned from tasks afterwards.
- Asking for a kind before the capture opens: slower than a capture should be.
- An app capture that always goes to the Inbox undated (#364): it left sorting what obviously belonged where it was captured.
- Today capturing undated, so stray thoughts never turn overdue: one rule for every day is simpler, and the pill drops the date.
- The Calendar's week or month dating a capture to the day the Calendar is on, which neither shows.
- An event captured on another day's page starting today, one rule wherever it's captured (#498): its date needed changing as well as its time.
- An event captured on another day's page starting at 9:00: a second rule for its time.
- Pills that open a picker of any space or date: slower than a capture should be.
- No limit on captures: replacing a key stops a leak only once its member notices.
- Capturing plain text and choosing its kind later: one more decision for every item.
- A Shortcut that opens Foyer at its capture field: Safari or the app opens for every capture.
- App Intents and a widget in the iPad app: native code and new dependencies, and no help on the iPhone.
