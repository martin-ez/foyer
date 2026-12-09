# Can items hold other items?
Decided in #80, #60, #29, #334, #332 and #419

**Applies when:** putting an item under another, showing or listing items with items under them, ticking, moving or deleting an item that holds others, or adding a kind of item.

**Answer:**
- **What can nest:** tasks and notes can hold items, and any item can sit under one, events included. A "Birthday party" task can hold the party's event, a shopping list and a note of ideas. Items nest as deep as people like: the data is the same at any depth, and the views decide how much to show.
- **Where children live:** an item always lives in its parent's space. Children move with their parent, and whoever sees the parent sees everything under it. Putting an item under a parent in another space moves it into that space, which is refused when it holds an occurrence of a repeating event, as such an occurrence moves only with its series (`where-do-calendar-events-live.md`).
- **Where children show:** each child is a sticker on its parent's body page, a note's first page for a note, placed below the last one, so people can write around them. The body page is made when the first child is added. Items at the top of a space have no sticker for being there: the space shows its tasks as a list (`how-do-tasks-work.md`). Lists show children indented under their parent, in the order people put them in, which each item's `position` stores among the items beside it (`what-is-an-item.md`).
- **A note's tasks in its space's list:** a note at the top of a space that holds tasks, at any depth, shows as a row in the space's list, at its own position among the space's tasks, with everything under it indented and foldable, as any item's children. Tapping its row opens the note in its notebook. The items under it move among themselves. A note with no task under it isn't listed: its notebook holds it.
- **Folding:** in a list, the items under an item fold away and unfold again with a control beside it. Each device remembers which items are folded, for each member who signs in on it, and forgets an item once nothing is under it. Nothing is stored in the household or synced.
- **Ticking** a parent with open tasks under it asks first whether to tick them too. Each task ticked keeps its own completion record (`how-do-tasks-work.md`).
- **Deleting** a parent with items under it asks first: delete them too, move them up to the parent's own parent, or move them to the top of the space, at the end of its list.
- **Storing and syncing:**
  - Each item has an optional `parent_id` (`what-is-an-item.md`).
  - `ItemSetParent {item_id, parent_id}` puts an item under a parent, or back at the top of its space when `parent_id` is empty, at the end of the list it joins. The change made last wins (`how-do-devices-stay-in-sync.md`).
  - The household refuses a change that would put an item under itself or under one of its own children. Two devices offline could otherwise make a loop, each moving one item under the other.
  - Moving a parent to another space moves everything under it, and sync sends or hides all of it.

**Why:** Breaking a task into smaller steps, next to a brainstorming note about it, is how people plan in Notion and Todoist. Children in their parent's space keep one rule for who sees what, so nobody sees a parent with children they can't open. Stickers on the parent's body page leave room to write around them. A task under a note belongs with the note, so the note's row keeps it beside the items it was put with, where it can be moved, while notes without tasks stay in their notebook and the list stays one of things to do. Folding keeps a long list short without hiding anything for good, and which items someone keeps folded is how they like to look at the list on that device, not part of the household. Asking before ticking or deleting a parent keeps one tap from changing things the person can't see from where they are.

**Rejected:**
- Only tasks and notes, as parents and children.
- Children in any space, where some people would see a parent with children they can't open.
- A fixed limit, such as Todoist's four levels.
- Children shown only in lists.
- A space's list showing a note's tasks after its own, under a line naming the note, with no row for it; or leaving them out of the list, on the note's first page and, when dated, on Today and the Calendar only (#419).
- Ticking everything under a parent without asking, as in Todoist; and refusing to tick a parent until everything under it is done.
- Always deleting children with their parent, as in Todoist and Notion; and always moving them up.
