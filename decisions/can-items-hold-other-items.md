# Can items hold other items?
Decided in #29, #60, #80, #332, #334, #419 and #753

**Applies when:** putting an item under another, showing items that hold others, ticking, moving or deleting a parent, or adding a kind of item.

**Answer:**
- **What nests:** tasks and notes can hold items, and any item can sit under one, events included. Items nest to any depth: the data is the same at every depth, and each view decides how much to show; a space's list shows three steps. Lines of a space's list can also sit under any item, events included, and move and go with it (`what-does-a-spaces-list-hold.md`).
- **Space:** a child always lives in its parent's space and moves with it, and whoever sees the parent sees everything under it. Putting an item under a parent in another space moves it there, which is refused for an occurrence of a repeating event, as it moves only with its series (`where-do-calendar-events-live.md`).
- **On pages:** each child is a sticker on its parent's body page, a note's first page for a note (`what-does-a-stickers-position-mean.md`). The body page is made when the first child is added. Items at the top of a space get no sticker for it.
- **In lists:** children show indented under their parent, in the order people put them in (`position`, `what-is-an-item.md`).
  - A note at the top of a space that holds tasks, at any depth, is a row in the space's list, at its own position, with everything under it indented. Tapping the row opens the note in its notebook. Its children move only among themselves. A note holding no task has no row: its notebook holds it.
  - A control beside a parent folds and unfolds its children. Each device remembers which items are folded for each member who signs in on it, and forgets an item once nothing is under it. Nothing is stored in the household or synced.
- **Ticking** a parent with open tasks under it asks first whether to tick them too. Each task ticked gets its own completion (`how-do-tasks-work.md`).
- **Deleting** a parent with items under it asks first: delete them too, move them up to the parent's own parent, or move them to the end of the space's list. The lines of text under it go with it.
- **Storing:** each item has an optional `parent_id`. `ItemSetParent {item_id, parent_id}` puts an item under a parent, or back at the top of its space when `parent_id` is empty, at the end of the list it joins; the change made last wins. The household refuses putting an item under itself or one of its descendants, a loop two offline devices could otherwise make.

**Why:**
- Breaking a task into steps, next to a note of ideas about it, is how people plan in Notion and Todoist.
- Children in their parent's space keep one rule for who sees what, so nobody sees a parent with children they cannot open.
- Stickers on the body page leave room to write around them.
- A task under a note belongs with it, so the note's row keeps it there, movable, while notes without tasks stay in their notebook and the list stays one of things to do.
- Folding keeps a long list short without hiding anything for good. Which items are folded is how one person likes to see a list on one device, not part of the household.
- Asking before ticking or deleting a parent stops one tap changing things the person cannot see.

**Rejected:**
- Only tasks and notes as children.
- Children in any space: some people would see a parent with children they cannot open.
- A depth limit, such as Todoist's four levels.
- Children shown only in lists.
- A note's tasks after the space's own, under a line naming the note, with no row for it; or left out of the list altogether (#419).
- Ticking everything under a parent without asking, as Todoist does; or refusing to tick a parent until everything under it is done.
- Always deleting children with their parent, as Todoist and Notion do; or always moving them up.
