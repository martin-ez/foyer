# Can items hold other items?
Decided in #29, #60, #80, #332, #334, #419, #753, #772, #810, #1032, #1036, #1043 and #1053

**Applies when:** putting an item under another, showing items that hold others, opening an item, or ticking, moving or deleting one that holds something.

**Answer:**
- **Any item can hold lines and items, and lines go in any item.** A document is what's in an item, in one order, at any depth. A space is one too, so everything but a space has a parent.
- **The space:** what's in an item always lives in its space, and whoever sees the item sees everything in it.
- **A move takes everything inside along,** ticks and stored ink included, to any document the member sees. A move to a private space takes it out of others' sight.
- **Headings** own the lines and items under them, up to the next heading of their size or bigger, by their order alone: sections are never stored.
- **Something made on the calendar** isn't a line on its space's page unless it becomes a task: the page shows it above its lines, under "Coming up", until it's past.
- **Deleting takes everything inside too,** hidden at once and kept for 30 days. Undo brings back exactly what that change deleted, with the same ids, so links to it still work. After 30 days the household erases it, and nothing can take its id.
- **Never inside itself:** the household refuses putting an item in itself or in anything it holds, a loop two offline devices could otherwise make.
- **The Budget** holds only budget items, lines in their documents, and headings in its sections, and nothing moves in or out of it (`how-does-the-budget-work.md`).

**Why:**
- Breaking a task into steps, next to a few words about it, is how people plan in Notion and Todoist.
- What an item holds staying in its space keeps one rule for who sees what, so nobody sees an item with something in it they can't open.
- People plan the way they write a page: a heading, a few notes, the tasks under them. One order for lines and items lets people move either the same way, and moving one changes only its own position.
- Sections kept only by order leave nothing to fall out of step when two people move lines offline.
- Lines are what people wrote on the page, in their order. What was made on the calendar was never put there, so it shows apart, and only while it's still ahead.

**Rejected:**
- Only tasks and notes holding items, or being held.
- What an item holds living in other spaces: some people would see an item with something in it they can't open.
- A depth limit, such as Todoist's four levels.
- Sections stored with their lines: more to keep in step.
- Notes and events of a space listed in sections at the end of its page (#810): the calendar and search find them.
