# What do devices keep, and what works offline?
Decided in #20, #89, #147, #268, #291, #747, #748, #1032, #1036, #1038, #1040, #1045, #1050, #1051, #1053 and #1269

**Applies when:** storing anything on a device, opening the app without a connection, deciding what works offline, or deleting what a device keeps when someone signs out or another member signs in.

**Answer:**
- **Each device keeps a copy of everything its member sees,** in a database of their own, with where it got to: IndexedDB on the web, and SQLite on the iPad (`expo-sqlite`). It opens from the copy at once, with a connection or without, and catches up from there.
  - It is only a copy: if an app update changes its layout, the app rebuilds it from the household. What waits to be sent is kept encoded, so a rebuild never loses it.
- **What waits for the household** is kept beside it: changes, and the files of pictures, which are uploaded before their line is sent. A picture that can't be sent holds back only its own line.
- **Open tabs share the copy.** Each sends its own changes, and those of tabs that have closed.
- **Offline,** everything works but these: changing words that are already there, changing the Budget's plan, though its bills can be ticked, and sharing a space or making it private. A line or an item added offline can be changed until it's sent.
  - The line or title someone is writing in as the connection drops stays open for 10 seconds, and closes only if Foyer is still offline then. What they type meanwhile waits like any other change, and goes on a line of its own if someone else changed the line (`how-do-devices-stay-in-sync.md`). A name in a draft of the Budget closes at once, since a draft's changes can't wait on the device.
- **With no member kept,** signing in needs a connection. With one, the app opens as them and checks the session once the backend answers (`how-do-people-sign-in.md`).
- **The web app's own files,** those of the deployed version, are kept in the browser's Cache Storage, with a service worker, and it opens from them without waiting on the network. It also keeps the version in use before, for a page still open on it, and forgets older ones. Installed on a phone or a computer, it asks the browser to keep them even when space runs short. How a deploy replaces them is in `how-do-changes-reach-the-household.md`.
- **Light, dark or like the device** is chosen on each device and kept only there, in its local storage.
- **The iPad** keeps its session's token in the Keychain.
- **Signing out** deletes the member's database and takes effect at once, with a connection or without. With unsent changes it asks first. Without a connection, the browser keeps a note to end the session on the backend, which it does as soon as it can, and opens as nobody until then.
- **A session that ends by itself,** or another member signing in, deletes all but what wasn't sent, which waits for that member to sign in again, whoever signs in meanwhile, and is only ever sent as theirs.
- **What the paper app left** on a device is deleted when the app next opens there: on the iPad, its database for each member, and in browsers, its IndexedDB database `foyer`, with anything it never sent.

**Why:**
- Waiting on the network before showing anything takes seconds on a phone's signal, and adding something is needed most away from Wi-Fi (#747). The app's files are only code, the same for every member, so keeping them holds nothing private.
- What a member sees is small enough for every device to keep, phones included, so pages and search open at once and can be read anywhere.
- SQLite writes only the rows that change; a file is written whole and slows as it grows.
- Offline work exists nowhere else, so an ended session must not lose it nor send it as someone else's. Each member's changes are only ever sent as theirs, so another sign-in is no reason to delete them (#291).
- A picture added offline exists nowhere else until it's uploaded, like any unsent change.
- Every deploy drops every connection for a few seconds, and closing the line at once interrupted whoever was writing just then (#1269).
- Changes mostly wait to be sent when there's no connection, so a sign-out that needed one would refuse exactly those who were just asked whether to lose them.

**Rejected:**
- Only letting the browser cache the web app's files whose names hold a hash: each open still waits on the network for the page, and nothing opens offline.
- The iPad's copy as JSON files, written whole.
- Waiting for the backend to say who is signed in before showing anything.
- Changing words already there while offline: two people would rewrite the same line apart, and one would find it doubled.
- Keeping the line someone is writing in open however long they're offline: they're never interrupted, but more often leave two versions of a line.
- Deleting an ended session's unsent changes when someone else signs in: offline work on a shared iPad is lost.
- Deleting a departed member's unsent changes: a new signal from the household for a few rows.
- Dropping changes kept longer than 90 days: offline work is lost (#268).
- Keeping the list of what the paper app never sent (#1053): the owner chose to remove it with that app.
