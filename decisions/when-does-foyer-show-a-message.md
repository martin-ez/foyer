# When does Foyer show a message?
Decided in #1392

**Applies when:** adding or changing a message at the foot of the page, or something people do that might need one.

**Answer:** only when the page can't confirm what happened, or gives no way to take it back. That's when at least one of these is true:
- **What was changed goes out of sight,** such as a line sent to a space, or a task put on a day of the calendar that only counts it.
- **Nothing on the page takes it back,** such as a delete, an archived space or a draft that became the plan.
- **More changed than the page shows,** such as the other dates of something that repeats, when a bill is due from then on, or who sees something. A move that changes who sees something always says so, even when it stays in sight.
- **Nothing happened, or someone else did it,** and the page doesn't say why.

Everything else is silent: putting lines in another order, inside something or out of it, moving something on the calendar to where it's named, or giving another space to something that stays in sight. Screen readers still say it, and nothing shows.

**Why:**
- A message for what someone just saw happen says nothing new, and covers part of the page for 5 seconds. Shown after everything, it's no longer read when it matters.
- What moved in sight can be moved back the same way. Ctrl Z, ⌘Z and the Undo in the toolbar take it back too (`how-do-people-take-back-what-they-did.md`).
- Nothing on a page says that everyone sees something from then on, or no longer.
- For someone who can't see the page, those words are the only sign that a line moved.

**Rejected:**
- A message with Undo after every move: most say what someone just saw.
- One after every move only where there's no keyboard attached, for its Undo: the same move would be confirmed on one device and not on another.
