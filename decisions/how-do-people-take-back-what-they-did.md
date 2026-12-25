# How do people take back what they did?
Decided in #57, #1294 and #1392

**Applies when:** changing Undo, or adding something people can do there. What a program did is taken back as `how-does-the-command-line-work.md` says.

**Answer:**
- **An Undo button in the toolbar over the keyboard** takes back the last thing someone did, typing included, one at a time. It does what Ctrl Z or ⌘Z does with a keyboard, is in every toolbar someone gets while writing, and leaves the keyboard on the screen up.
- **A message's Undo** is for the one thing the message says was done. Only what the page can't confirm or take back has a message (`when-does-foyer-show-a-message.md`). A line moved in sight is moved back by hand, or with the toolbar's Undo, Ctrl Z or ⌘Z.
- **Only what someone did is taken back, or nothing.** Once someone else has changed the same thing, such as by ticking a task someone just made or writing in it, Undo changes nothing and says "It has changed since, so it can’t be undone". Lines that link to it from a space the device can't see don't count. #1427 will hold to this for something done in several parts, which can still be taken back halfway.
- **A message's Undo takes back the very change it's about,** so Ctrl Z goes on to what came before it, and never brings the change back.
- **There's no redo, and no shake to undo.**

**Why:** on a phone, or an iPad without a keyboard, a message's Undo is gone after a few seconds and never covers typing. The button is in sight while someone writes, and needs no permission. What someone else added to a page is theirs, and undoing what it's in would lose it without a word.

**Rejected:**
- A shake, as iPhones do: the browser first asks for permission to read motion, and the iPad app needs native code or a new dependency.
- Only the message's Undo.
