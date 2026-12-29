# How does capture work?
Decided in #22, #157, #1040, #1115 and #1595

**Applies when:** adding something without opening its place in the app, capturing from an iOS Shortcut, or changing capture keys.

**Answer:**
- **In the app,** what's added goes where the person is: on Today or a day, it's a task for that day in their Inbox, and on a page, a row of the same kind as its last. In the Inbox, the first row is a task, and so is one after an event. Search adds what was typed to the Inbox, as a task. The Inbox holds these until their person sorts them into a space.
- **From an iOS Shortcut,** launched from a widget or the Action Button, the title goes straight to the household with a capture key: `foyer.capture.v1.CaptureService.Capture {title}`, a plain HTTP POST of JSON with `Authorization: Bearer <key>`. The household adds the task at the end of the member's Inbox, as if their device had sent it.
  - A refusal comes with a sentence the Shortcut shows.
  - The Shortcuts app can't queue, so a capture made offline is lost, and sending one twice makes two tasks.
- **Each member has at most one capture key.** It works only for `Capture`, at most 100 times a day, by UTC. It doesn't expire, and stops when it's replaced or removed, or while its member's email is off the allowlist.
- **The key is made in Settings,** under Shortcut, and shown once, since only its hash is kept. Replacing or removing it asks first.

**Why:**
- Capture must be as fast as Todoist's. Sorting later, as in Getting Things Done, keeps it instant, and what's added on a day usually belongs there.
- Most of what's captured is something to do, and an event made on the calendar is a line of the Inbox, so whoever writes there next would otherwise get text without a ring to tick.
- The native app is only on the iPad, and the Action Button is on the iPhone, where a Shortcut works without Foyer open and without native code.
- A Shortcut may go unused for months, so its key doesn't expire. All it can do is add tasks to one Inbox.
- A leaked key, such as from a screenshot, could fill an Inbox before anyone notices. 100 a day is far more than anyone captures by hand.

**Rejected:**
- Asking what kind of thing it is before anything is typed: slower than a capture should be.
- A Shortcut that opens Foyer: Safari or the app opens for every capture.
- App Intents and a widget in the iPad app: native code and new dependencies, and no help on the iPhone.
- The key inside Connected apps: it only adds tasks, and would sit beside keys that can do all their member can.
