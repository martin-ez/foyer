# Can items hold other items?
Decided in #29, #60, #80, #332, #334, #419, #753, #772, #810, #1032 and #1036

**Applies when:** putting an item under another, showing items that hold others, opening a task or an event, ticking, moving or deleting a parent, or adding a kind of item.

**Answer:**
- **What nests:** any item can hold items and sit under another: tasks, notes and events. Items nest to any depth: the data is the same at every depth, and each view decides how much to show; a space's list shows three steps. Lines of a space's list can also sit under a task or an event, never a note, and move and go with it (`what-does-a-spaces-list-hold.md`).
- **A task's or an event's document** is everything under it: the lines and items whose parent it is, in one order, typed as a space's list is (`what-does-a-spaces-list-hold.md`). A task or an event opens as its document, never as a page; a note keeps its pages and ink. In a space's list, a task shows only the items under it, never its lines.
- **Under an event,** everything stays in Foyer: nothing under it is written to Google Calendar, and an event under it is its own event there. An occurrence of a repeating event keeps what's under it when its series changes in Google, as it keeps its stickers (`where-do-calendar-events-live.md`).
- **Space:** a child always lives in its parent's space and moves with it, and whoever sees the parent sees everything under it. Putting an item under a parent in another space moves it there, which is refused for an occurrence of a repeating event, as it moves only with its series (`where-do-calendar-events-live.md`).
- **On pages:** each child of a note is a sticker on the note's first page (`what-does-a-stickers-position-mean.md`). Items at the top of a space, or under a task or an event, get no sticker for it: they're rows of the list or of the document.
- **In lists:** children show indented under their parent, in the order people put them in (`position`, `what-is-an-item.md`).
  - A note or an event at the top of a space that holds a task, at any depth, is a line in the space's list, at its own position, with everything under it indented. Tapping the line opens the note in its notebook, or the event's document. A note's children move only among themselves. A note or an event holding no task has no line: its notebook or the Calendar holds it, and the space's list lists it in its Notes or Events section (`what-does-a-spaces-list-hold.md`).
  - A control beside a parent folds and unfolds its children. Each device remembers which items are folded for each member who signs in on it, and forgets an item once nothing is under it. Nothing is stored in the household or synced.
- **Ticking** a parent with open tasks under it asks first whether to tick them too. Each task ticked gets its own completion (`how-do-tasks-work.md`).
- **Deleting** a parent with items under it asks first: delete them too, move them up to the parent's own parent, or move them to the end of the space's list. The lines of text under it go with it.
- **Storing:** each item has an optional `parent_id`. `ItemSetParent {item_id, parent_id}` puts an item under a parent, or back at the top of its space when `parent_id` is empty, at the end of the list it joins; the change made last wins. The household refuses putting an item under itself or one of its descendants, a loop two offline devices could otherwise make.

**In the new app** (`how-is-foyer-being-rebuilt-around-documents.md`):
- **Any item can hold lines and items, and lines go in any item.** A document is what's in an item, in one order, at any depth. A space is one too, so everything but a space has a parent.
- **A move takes everything inside along,** ticks and stored ink included, to any document the member sees. A move to a private space takes it out of others' sight.
- **Deleting takes everything inside too,** hidden at once and kept for 30 days. Undo brings back exactly what that change deleted, with the same ids, so links to it still work. After 30 days the household erases it, and nothing can take its id.
- **The Budget** holds only budget items, lines in their documents, and headings in its sections, and nothing moves in or out of it.

**Why:**
- Breaking a task into steps, next to a note of ideas about it, is how people plan in Notion and Todoist.
- Children in their parent's space keep one rule for who sees what, so nobody sees a parent with children they cannot open.
- Stickers on a note's page leave room to write around them.
- An event's document holds what to do or bring for it, as a task's does, while Google keeps only the event (#772).
- A task under a note or an event belongs with it, so the note's or event's line keeps it there, movable, while those without tasks stay in their notebook or on the Calendar and the list stays one of things to do.
- Folding keeps a long list short without hiding anything for good. Which items are folded is how one person likes to see a list on one device, not part of the household.
- Asking before ticking or deleting a parent stops one tap changing things the person cannot see.

**Rejected:**
- Only tasks and notes as children.
- Only tasks and notes holding items (#772): an event's document could hold only text.
- Each child a sticker on its task's or event's body page, as before #772: a task's writing is typed in its document, like a space's list.
- Children in any space: some people would see a parent with children they cannot open.
- A depth limit, such as Todoist's four levels.
- Children shown only in lists.
- A note's tasks after the space's own, under a line naming the note, with no row for it; or left out of the list altogether (#419).
- Every note and event of a space as a line in its list (#810): a busy space's list would fill with each note of its notebook and each event of its calendar.
- Ticking everything under a parent without asking, as Todoist does; or refusing to tick a parent until everything under it is done.
- Always deleting children with their parent, as Todoist and Notion do; or always moving them up.
