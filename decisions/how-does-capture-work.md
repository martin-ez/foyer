# How does capture work?
Decided in #22, #157, #1040, #1051, #1115 and #1053

**Applies when:** adding a task without opening its place in the app, capturing from an iOS Shortcut, or changing capture keys.

**Answer:**
- **In the app,** what's added goes where the person is: a task on Today or a day is for that day, in their Inbox, and anything else is a line of the page in front (`how-are-days-and-times-picked.md`). Search adds what was typed to the Inbox, as a task. Offline it waits with every other change.
- **The Inbox** holds what's added until its person sorts it into a space.
- **From an iOS Shortcut,** launched from a widget or the Action Button, the title goes straight to the household with a capture key, never a session: `foyer.capture.v1.CaptureService.Capture {title}`, a plain HTTP POST of JSON with `Authorization: Bearer <key>`.
  - The household makes the task as if the key's member had pushed it, with its own time as `at`, at the end of their Inbox. Their devices receive it through sync.
  - It is refused as unauthenticated for a missing, wrong, replaced or removed key, or a member whose email has left the allowlist; as an invalid argument for a blank or too long title, with a sentence the Shortcut shows; and as resource exhausted after the key's 100th capture of the UTC day, with "This key has made 100 captures today. Replace it if you didn't make them." Refused captures do not count.
  - While the paper app's store is frozen for the switch, it is refused as unavailable, with "Foyer is moving to its new app. Try again in a few minutes."
  - The Shortcuts app cannot queue, so a capture made offline is lost, and sending one twice makes two tasks.
- **Capture keys:** each member has at most one, in the `capture_keys` table: `id` (a UUID version 7), `member_id`, `token_hash` (a SHA-256 hash of the key, which is 32 random bytes, as for sessions), `created_at`, `last_used_at` (updated at most once a day), and `captures_day` with `captures`, the UTC day of its last capture and how many it made that day, stored so the limit holds while the household sleeps. A replaced key starts at zero, in a row of its own.
  - At the switch, the new store took over the keys, so a Shortcut goes on working.
  - The key is shown once, when made, and never sent again. It works only for `Capture`, and does not expire. It stops when replaced or removed, or while its member's email is off the allowlist.
  - `CaptureService` calls, for a signed-in member: `MakeKey {}` returns `{key}`, replacing any key they had; `RemoveKey {}`; `GetKey {}` returns `{exists, created_at, last_used_at}`.
  - A "Shortcut" row in Settings, after Google Calendar, opens a page of its own, with the address and the key. Replacing or removing a key asks first.

**Why:**
- Capture must be as fast as Todoist's; sorting later, as in Getting Things Done, keeps it instant.
- What's added on a day usually belongs there, so starting from the view saves sorting it later.
- The native app is iPad-only, and the Action Button is on the iPhone, so a Shortcut calling the household works there without Foyer open or native code. A Shortcut has no sync connection or offline queue to share.
- A Shortcut may go unused for months, so its key does not expire. It can only add tasks to its member's Inbox, so one key each is enough.
- In Settings, what rarely changes has a page of its own. Foyer keeps only a key's hash, so a key replaced or removed by mistake can't be put back.
- A leaked key, from a shared Shortcut or a screenshot, could fill an Inbox with thousands of tasks before anyone notices, and each capture counts against the free plan's daily requests. 100 a day is far more than anyone captures by hand.

**Rejected:**
- Asking what kind of thing it is before anything is typed: slower than a capture should be.
- No limit on captures: replacing a key stops a leak only once its member notices.
- A Shortcut that opens Foyer at its capture field: Safari or the app opens for every capture.
- App Intents and a widget in the iPad app: native code and new dependencies, and no help on the iPhone.
- The key inside "Connected apps" (#1115): it comes later, so a leaked key couldn't be replaced until then, and it would put a key that only adds tasks beside keys that can do all their member can.
- No place for the key in the app (#1115): nobody could set up a Shortcut or replace a leaked key.
