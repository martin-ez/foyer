# What is an item?
Decided in #753, #1032, #1033, #1036, #1037, #1043 and #1511

**Applies when:** storing or changing anything people make, adding a field to it, putting one thing in another, moving or deleting something that holds others, or turning text into an item or back.

**Answer:** Foyer stores one kind of thing, an item, `foyer.documents.v1.Item`, and every item is a document.
- **What an item is, is set on it.** Whether it's a task, when it is, how it repeats and its icon are values, so nothing turns into another kind. A space is an item without a parent (`what-is-a-space-and-who-can-see-it.md`), a budget item is one in the Budget, with a kind and an amount (`how-does-the-budget-work.md`), and a habit is one in someone's Habits, with a colour (`how-do-habits-work.md`).
- **Its title** is plain text, trimmed, at most 500 Unicode code points, and can be empty.
- **Its document** is the lines and items in it, in one order. Any item can hold both, at any depth. Its words are its lines (`how-is-typed-text-stored.md`), and only Google gives it a description, which can't be changed in Foyer (`how-does-foyer-keep-google-calendar-in-step.md`).
- **The order is stored** as the `position` of each line and item, a fractional index, so moving one changes only its own. Equal positions sort by id.
- **A heading owns what's under it,** up to the next heading of its size or bigger, by their order alone. Sections are never stored.
- **Something made on the calendar has no `position`.** It belongs to its space without being a line of the page, which shows it above its lines, under "Coming up", until it's past. The Inbox lists it with its lines. Once it's a task, it's a line like any other.
- **What's in an item is in its space,** so whoever sees an item sees everything in it.
- **Moving an item takes everything in it along,** ticks included. The household refuses putting an item inside itself or anything it holds, which two offline devices could otherwise do.
- **Deleting an item takes everything in it too,** hidden at once and kept for 30 days. Undo brings back exactly what that deletion took, with the same ids, so links to it work again. After 30 days the household erases it, and nothing can take its id. A habit is only ended, so that its days stay (`how-do-habits-work.md`).
- **A line and an item share their ids.** A line made an item keeps its id, its place, and who made it and when, and so does an item turned back into text. A change to an item that has meanwhile turned back into text makes it the item again, so nothing someone did is lost.
- **An emptied item turns back into text** once its person leaves it. Their device asks and the household decides, since only it knows of links from spaces they can't see. A task, a space, a budget item and a habit stay as they are, and so does an item with a date, an icon, a description, past ticks, anything in it, a link to it or someone else writing in it. One without a title is deleted.

**Why:**
- With a kind for each, tasks, notes and events need rules of their own, and one that became another can't turn back. As one kind of thing, any of them can hold text, be ticked, have a date and turn back.
- People plan the way they write a page: a heading, a few notes, the tasks under them. One order lets them move any of it the same way.
- Phones come first, and a document fits any screen.
- What an item holds staying in its space keeps one rule for who sees what.

**Rejected:**
- Pages of paper with things placed on them, which Foyer had until December 2026: a page has one size, and doesn't fit a phone.
- A kind or a table for each kind of thing: turning one into another would copy it under a new id and move what it holds.
- A description beside the document: the same words would have two places.
- What an item holds living in other spaces: people would see an item with something in it they can't open.
- Sections stored with their lines: more to keep in step when two people move lines offline.
- Titles without a limit: a very long one fails to save, with an unclear reason.
- Bold and italic in titles: every place that shows a title would have to draw them.
