# What do devices keep, and what works offline?
Decided in #291, #747, #748, #1032, #1033, #1038, #1269, #1427 and #1512

**Applies when:** storing anything on a device, opening the app without a connection, deciding what works offline, or deleting what a device keeps when someone signs out or another member signs in.

**Answer:**
- **Each device keeps a copy of everything its member sees,** in a database of their own: IndexedDB on the web, and SQLite on the iPad. The app opens from it at once, with a connection or without, and catches up from there. It's only a copy, so the app can start it over from the household. Pictures' files aren't in it, and only show offline where the browser or the iPad still has them.
- **What waits for the household is kept beside it,** also when the copy starts over: changes, and the files of pictures, which are uploaded before their line is sent. A picture that can't be sent holds back only its own line.
- **Open tabs share the copy.** Each sends its own changes, and those of tabs that have closed.
- **Offline, people can read, add, tick, move and delete.** They can't change words that are already there, change the Budget's plan, though its bills can be ticked, share a space or make it private, search by meaning, or change what Settings asks the household for, such as Google Calendar. What was added offline can be changed until it's sent.
  - What someone is writing in as the connection drops stays open for 10 seconds, and closes only if Foyer is still offline then. Its toolbar goes with it, as when they stop typing, and they tap the line to go on once they're back. A name in a draft of the Budget closes at once, since a draft's changes can't wait on the device.
- **Signing in needs a connection.** After that, the app opens as the member it keeps, and checks the session once the backend answers.
- **The web app's own files** are kept by a service worker, and it opens from them without waiting on the network. It keeps the version before too, for a page still open on it. How a deploy replaces them is in `how-do-changes-reach-the-household.md`.
- **Light, dark or like the device** is chosen on each device, and kept only there.
- **The daily puzzles a device made,** and the boards left halfway, are kept only there too (`how-does-the-daily-puzzle-work.md`).
- **Signing out deletes the member's copy** and takes effect at once, with a connection or without. With unsent changes, it asks first. Offline, the device keeps a note to end the session on the backend as soon as it can.
- **When a session ends by itself, or another member signs in,** all goes but what wasn't sent. That waits for its member to sign in again, whoever signs in meanwhile, and is only ever sent as theirs.

**Why:**
- Waiting on the network before showing anything takes seconds on a phone's signal, and adding something is needed most away from Wi-Fi.
- What a member sees is small enough for every device to keep, so pages and search open at once and can be read anywhere.
- Unsent work exists nowhere else, so an ended session must not lose it, nor send it as someone else's.
- Every deploy drops every connection for a few seconds, and closing the line at once interrupted whoever was writing.
- A sign-out that needed a connection would refuse exactly those with unsent changes, who were just asked whether to lose them.

**Rejected:**
- Leaving the web app's files to the browser's cache: each open still waits on the network for the page, and nothing opens offline.
- The iPad's copy as JSON files: a file is written whole, and slows as it grows.
- Waiting for the backend to say who is signed in before showing anything.
- Changing words already there while offline: two people would rewrite the same line apart, and one would find it doubled.
- Keeping what someone is writing in open however long they're offline: it more often leaves two versions of a line.
- Keeping the toolbar once the line has closed, with the tools that change words off: on a phone, it covers the foot of the page meanwhile.
- Dropping changes kept longer than 90 days, or those of a member who left: offline work is lost, or a new signal is needed for a few rows.
