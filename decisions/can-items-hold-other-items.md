# Can items hold other items?
Decided in #29, #60, #80, #332, #334, #419, #753 and #772

**Applies when:** putting an item under another, showing items that hold others, opening a task or an event, ticking, moving or deleting a parent, or adding a kind of item.

**Answer:**
- **What nests:** any item can hold items and sit under another: tasks, notes and events. Items nest to any depth: the data is the same at every depth, and each view decides how much to show; a space's list shows three steps. Lines of a space's list can also sit under a task or an event, never a note, and move and go with it (`what-does-a-spaces-list-hold.md`).
- **A task's or an event's document** is everything under it: the lines and items whose parent it is, in one order, typed as a space's list is (`what-does-a-spaces-list-hold.md`). A task or an event opens as its document, never as a page; a note keeps its pages and ink. In a space's list, a task shows only the items under it, never its lines.
- **Under an event,** everything stays in Foyer: nothing under it is written to Google Calendar, and an event under it is its own event there. An occurrence of a repeating event keeps what's under it when its series changes in Google, as it keeps its stickers (`where-do-calendar-events-live.md`).
- **Space:** a child always lives in its parent's space and moves with it, and whoever sees the parent sees everything under it. Putting an item under a parent in another space moves it there, which is refused for an occurrence of a repeating event, as it moves only with its series (`where-do-calendar-events-live.md`).
- **On pages:** each child of a note is a sticker on the note's first page (`what-does-a-stickers-position-mean.md`). Items at the top of a space, or under a task or an event, get no sticker for it: they're rows of the list or of the document.
- **In lists:** children show indented under their parent, in the order people put them in (`position`, `what-is-an-item.md`).
  - A note at the top of a space that holds tasks, at any depth, is a row in the space's list, at its own position, with everything under it indented. Tapping the row opens the note in its notebook. Its children move only among themselves. A note holding no task has no row: its notebook holds it.
  - A control beside a parent folds and unfolds its children. Each device remembers which items are folded for each member who signs in on it, and forgets an item once nothing is under it. Nothing is stored in the household or synced.
- **Ticking** a parent with open tasks under it asks first whether to tick them too. Each task ticked gets its own completion (`how-do-tasks-work.md`).
- **Deleting** a parent with items under it asks first: delete them too, move them up to the parent's own parent, or move them to the end of the space's list. The lines of text under it go with it.
- **Storing:** each item has an optional `parent_id`. `ItemSetParent {item_id, parent_id}` puts an item under a parent, or back at the top of its space when `parent_id` is empty, at the end of the list it joins; the change made last wins. The household refuses putting an item under itself or one of its descendants, a loop two offline devices could otherwise make.

Not built yet: a task or an event opening as its document, with no body page or stickers of its children, #773; a space's list showing only a task's items under it, #774.

**Why:**
- Breaking a task into steps, next to a note of ideas about it, is how people plan in Notion and Todoist.
- Children in their parent's space keep one rule for who sees what, so nobody sees a parent with children they cannot open.
- Stickers on a note's page leave room to write around them.
- An event's document holds what to do or bring for it, as a task's does, while Google keeps only the event (#772).
- A task under a note belongs with it, so the note's row keeps it there, movable, while notes without tasks stay in their notebook and the list stays one of things to do.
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
- Ticking everything under a parent without asking, as Todoist does; or refusing to tick a parent until everything under it is done.
- Always deleting children with their parent, as Todoist and Notion do; or always moving them up.
