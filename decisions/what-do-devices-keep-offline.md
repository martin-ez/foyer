# What do devices keep, and what works offline?
Decided in #20, #89, #147, #268, #291, #317, #747, #748, #772, #917, #1038, #1045, #1050 and #1051

**Applies when:** storing anything on a device, opening the app without a connection, deciding what works offline, or deleting what a device keeps when someone signs out or another member signs in.

**Answer:**
- **The web app** keeps what it receives in memory only, and catches up in full each time it opens.
  - It keeps its member's unsent changes in the browser's IndexedDB, encoded as sent: from when each is made until the household commits or refuses it.
  - When it next opens and connects, it sends them again, as the same changes, before anything new, each action's changes together. A change kept by two tabs is applied once.
  - They are kept for the member who made them, and forgotten when that member signs out or their session ends. Another member signing in on the browser never sends them.
  - It keeps the signed-in member, as `GetSession` last sent them, and the household's spaces, archived ones too, in one IndexedDB record, each encoded as sent. The spaces are kept whenever they change once it has caught up. It shows the kept spaces until the household has caught up, then the household's own.
    - A browser keeps one member at a time: another member signing in replaces the member and forgets the spaces. Signing out, or an ended session, forgets both.
  - It keeps the files of each picture it stuck, with its page and its shape, in IndexedDB beside its unsent changes, until the household commits or refuses the sticker. The files of pictures it shows it leaves to the browser's cache, which keeps what the household's addresses send (`how-do-the-apps-and-the-backend-talk.md`).
  - It keeps its own files, those of the deployed version, in the browser's Cache Storage, with a service worker, and opens from them without waiting on the network, with a connection or without. It also keeps the version in use before, for a page still open on it, and forgets older ones. Installed on a phone or a computer, it asks the browser to keep them even when space runs short. The emoji font isn't kept: pages fetch it when some text needs it. How a deploy replaces them is in `how-do-changes-reach-the-household.md`.
- **The iPad** keeps a copy of what it receives in a SQLite database of the signed-in member's own (`expo-sqlite`).
  - The copy holds the rows the household sends, the strokes of the pages it keeps, uncommitted changes, the household's cursor and generation, and each kept page's cursor.
  - At launch the iPad reads it, then catches up from its cursor.
  - It is only a copy: if an app update changes its layout, the app rebuilds it from the household. Unsent changes are kept encoded, so a rebuild never loses them, nor the files of the pictures they stick, which it keeps beside them until the sticker is committed or refused.
- **Pages whose ink the iPad keeps:** this month's page; this week's and next week's pages and their days; and the 30 pages opened most recently on this iPad.
  - When a page leaves the set, its strokes are deleted, except those still unsent.
  - It also keeps both files of each picture on those pages, fetched once online, and deletes them when the page leaves the set. A picture opened offline without its picture file shows its thumbnail.
  - When each page was last opened is kept only on the iPad, never synced.
  - Online, the iPad pulls each kept page's ink when it catches up, from that page's cursor, then receives new strokes as they are committed (`how-do-devices-stay-in-sync.md`).
- **The iPad and the web app open without a connection** as the member they keep: they show what they keep at once, say when they are offline, connect in the background, and check the session with `GetSession` once the backend answers (`how-do-people-sign-in.md`). With no kept member, signing in needs a connection.
- **Offline on the web,** the capture adds to the kept spaces, and the views show what was added since the app opened. A task dated for a day places its sticker without seeing that day's page, so it may sit on another sticker until someone moves it.
- **Offline on the iPad:**
  - Pages whose ink it keeps open, and can be written on and erased.
  - Stickers can be placed and moved, and items changed, anywhere, since all that data is on the iPad.
  - Pictures can be stuck on a note's page: only the iPad shows them, waiting to send, until it is online and has uploaded their files.
  - Typed text is read-only (`how-is-typed-text-stored.md`).
  - Everything queues and syncs when the connection returns.
  - A page whose ink it does not keep does not open: the app says the page is not on this iPad, and opens it once back online.
  - A page nobody else can have written on yet does open: a fresh note's page, or a page the iPad made, with its item or added to a note, until the household has it. So a note can be started offline. Calendar pages never count, since every device names them by date.
- **Signing out and ended sessions:**
  - Signing out by hand with unsaved changes asks first, on the iPad and the web.
  - Signing out deletes the iPad's copy, and the web app's kept member and spaces.
  - When the household ends the session (found by `GetSession`, or by code 4401 on the sync connection), or another member opens on the iPad, as after signing in over the member, the iPad forgets the token and the member and deletes the copy except the member's unsent changes. It keeps those until that member signs in again, whoever signs in meanwhile, and sends them then, even for a member who has left the household.

**In the new app** (`how-is-foyer-being-rebuilt-around-documents.md`):
- **Each device keeps a copy of everything its member sees,** in a database of their own, with where it got to: IndexedDB on the web, and SQLite on the iPad (`expo-sqlite`). It opens from the copy at once, with a connection or without, and catches up from there.
- **What waits for the household** is kept beside it: changes, and the files of pictures, which are uploaded before their line is sent. A picture that can't be sent holds back only its own line.
- **Open tabs share the copy.** Each sends its own changes, and those of tabs that have closed.
- **Offline,** everything works but these: changing words that are already there, changing the Budget's plan, though its bills can be ticked, and sharing a space or making it private. A line or an item added offline can be changed until it's sent.
- **Light, dark or like the device** is chosen on each device and kept only there, in its local storage.
- **Signing out** deletes the member's database and takes effect at once, with a connection or without. Without one, the browser keeps a note to end the session on the backend, which it does as soon as it can, and opens as nobody until then. A session that ends by itself, or another member signing in, deletes all but what wasn't sent, which waits for that member to sign in again.
- **What was never sent from today's app** before the switch stays in that app's own database, for the new app to list, until its member ticks it off. Signing out of the new app keeps it for them.
- **Which app opens** at Foyer's usual address is kept in each browser's local storage, until the backend says another (`how-is-foyer-being-rebuilt-around-documents.md`).
- **The iPad** keeps its session's token in the Keychain, where today's app does, so nobody signs in again at the switch. What it never sent from today's app isn't listed yet, #1221.

**Why:**
- The iPad is where people write, and it must work without a connection (#20). People write next on the current calendar and the pages in use, and a fixed set keeps the kept ink from growing with use.
- Kept pages are no use offline if the app waits for the backend before showing them.
- Every open of the web app waited on a dozen round trips before showing anything, seconds on a phone's signal, and nothing opened offline, so capture was slowest away from Wi-Fi (#747). The app's files are only code, the same for every member, so keeping them holds nothing private.
- Even from its kept files, the web app waited for `GetSession` and then the household's spaces before the capture could add anything, and offline it never could (#748). The member and the spaces are all the capture needs, a few kilobytes, and the backend still checks the session on every call. Keeping them in every browser costs a shared computer only a first name and the member's space names, which signing out forgets.
- Ink is most of the data. Everything else is small enough for every device to hold, so lists, search and capture work offline.
- SQLite writes only the rows that change; a file is written whole and slows once a page holds thousands of strokes.
- A change made offline in a tab, such as a captured task, was lost if the tab closed before the connection returned (#147). Only unsent changes exist nowhere else: what a device received comes back when it catches up.
- Offline work exists nowhere else, so an ended session must not lose it nor send it as someone else's. Each member's changes are only ever sent as theirs, so another sign-in is no reason to delete them (#291).
- The iPad cannot tell who left the household: member records stay, and emails never leave the server.
- Writing on a page whose ink the iPad lacks would put new ink over ink nobody there can see.
- A picture stuck offline exists nowhere else until it's uploaded, like any unsent change, and a picture on a kept page should show offline as its ink does. A browser already keeps what an address sends it, so the web app needs no copy of its own.
- Changes mostly wait to be sent when there's no connection, so a sign-out that needed one would refuse exactly those who were just asked whether to lose them.
- The new app holds no ink on its devices, so what a member sees is small enough for a browser to keep, and phones, which have only the web app, open at once and can be read anywhere.

**Rejected:**
- Every device holding the whole household, ink included: it grows by gigabytes over the years.
- Only letting the browser cache the web app's files whose names hold a hash: each open still waits on the network for the page, and nothing opens offline.
- Today's web app keeping everything it receives except ink, like the iPad's copy: views would show at once, but the web would have a second copy of the household to keep in step with the iPad's.
- Keeping the member and the spaces only in the installed web app: a tab on a computer would still wait for the backend to capture.
- The iPad's copy as JSON files, written whole.
- The ink of every page opened in the last 30 days, which grows with use; or of calendar pages only, which leaves notes needing a connection.
- Opening a page the iPad does not keep blank offline, with others' ink appearing later.
- Waiting for the backend to say who is signed in before showing anything.
- Changing words already there while offline, in the new app: two people would rewrite the same line apart, and one would find it doubled.
- Deleting an ended session's unsent changes when someone else signs in: offline work on a shared iPad is lost.
- Deleting a departed member's unsent changes: a new signal from the household for a few rows.
- Dropping changes kept longer than 90 days: offline work is lost (#268).
