# What does a space's list hold?
Decided in #753, #772, #876, #810, #1032, #1036 and #1043

**Applies when:** storing, syncing, ordering or showing what a space's list holds beside its items, such as lines of text and headings, turning a line into a task or back, putting a line under an item, what a task's or an event's document holds, or the Notes and Events sections a space's list ends with.

**Answer:**
- **A space's list is one document:** its tasks, notes and events, as `can-items-hold-other-items.md` says, and **lines** typed in place between them: text, headings H1 to H3, and bulleted and numbered lines. Today, the Calendar's days and the Inbox's list are not affected.
- **A task's or an event's document** is the lines and items under it, in the same order (`can-items-hold-other-items.md`). A space's list shows only its own lines: a line under a task or an event shows only in that item's document.
- **Headings** own the lines and items under them, up to the next heading of their size or bigger, by their order alone: sections are never stored. Which headings are folded is kept on each device for each member, as folded items are, never synced.
- **Lines,** in `list_lines`, sent as `foyer.lists.v1.ListLine`:
  - `id`: a UUID version 7 made by the device (`what-does-an-id-look-like.md`). A line and an item never share an id, and an id a line or an item had is never used again but by turning one into the other.
  - `space_id`, which decides who sees it (`what-is-a-space-and-who-can-see-it.md`).
  - `parent_id`: the task, event or budget item it's under, in its space, or empty at the top of the list. Never a note, whose writing is on its pages: the household refuses one. Lines are never parents.
  - `position`: in the same fractional order as items' (`what-is-an-item.md`). Lines and items under the same parent sort together, by position, then by id, so text can sit between two tasks, and the household puts a new item after every item and line at the end of its list. `parent_id` and `position` change together, as one value, with `place_at` and `place_change_id`.
  - `markdown`: one line, with exactly the rules of a text block's `markdown` (`how-is-typed-text-stored.md`), so a list line and a page's block share one format and the same typing tools. Empty for an empty line of text. It keeps `markdown_at` and `markdown_change_id`.
  - `created_by`, `created_at`.
  - `budget_kind`: the section of the Budget space's list a line at its top is in, required there and refused on every other line (`how-does-the-budget-work.md`).
- **Changes,** by any member who sees the space, the change made last winning (`how-do-devices-stay-in-sync.md`):
  - `ListLineCreate {line_id, space_id, parent_id, position, markdown, budget_kind}`. Under an item deleted meanwhile, it has no effect, as the line would have gone with it.
  - `ListLineEdit {line_id, markdown}`, sent after a second's pause in typing and when the person leaves the line, as a block's text is.
  - `ListLineMove {line_id, parent_id, position}`: within its space. A line changes space only with the item it's under. In the Budget space, a line keeps its parent.
  - `ListLineDelete {line_id}`, which leaves a tombstone.
  - A change to a deleted line has no effect. Inside an archived space, every change is refused.
- **Under an item:** a line moves with its item to another space, out of sight of those who can't see it, and is deleted with it, without asking. The data nests to any depth, and a space's list shows three steps: Tab does nothing past the third, and anything deeper shows at the third.
- **Turning a line into a task, and back,** keeps its id, space, parent, position, and who made it and when, in one change, so it doesn't move or flicker on other devices and Undo puts it back exactly. The kind it leaves keeps a tombstone.
  - `ListLineToTask {line_id, title}`: the title is trimmed, and refused if blank or too long. Refused in the Budget space, which holds no tasks.
  - `TaskToListLine {item_id, markdown}`: only for a task with nothing to lose, with no completions, stickers, date, description, page, or items or lines under it. The household refuses any other, so a tick made on another device meanwhile is kept. The app offers it only for such a task, and dims it with a line saying why for any other.
- **Bold and italic** apply only to text and headings: on a task's line they're dimmed, and titles stay plain text everywhere.
- **Notes and Events:** every space's list, the Inbox's included, ends with two sections after its own lines, "Notes" and "Events", which only read, so all of a space's notes and events can be found from its list. They are worked out from the items, never stored or sent.
  - Each is folded at first, with a count, and opens like a folded heading. A section with nothing in it isn't shown. Which are open is kept on each device for each member, as heading folds are, never synced.
  - **Notes:** every note of the space, at any depth, the one changed last first. A note that holds a task shows here as well as in its line.
  - **Events:** the events that haven't ended yet, at any depth, the soonest first. A repeating series shows once, at its next occurrence, marked as repeating. Past events stay on the Calendar.
  - Tapping a row opens the note in its notebook, or the event's document, as a line does.
- **Done tasks** show in a space's list unless the space hides them, the same for everyone in it (`what-is-a-space-and-who-can-see-it.md`). Lines never hide.

**In the new app** (`how-is-foyer-being-rebuilt-around-documents.md`), a space's list is its document, like any other item's, so this record's rules for lines are those in `how-is-typed-text-stored.md` and `can-items-hold-other-items.md`. A line can go in any item, a line and an item turn into each other with the same id and place, and there are no Notes and Events sections. Something made on the calendar isn't a line on its space's page unless it becomes a task: the page shows it above its lines, under "Coming up", until it's past.

**Why:**
- People plan in a list the way they write a page: a heading, a few notes, the tasks under them. One order for lines and items lets dragging, ⌥↑ and ⌥↓, and Tab move either the same way, and moving one changes only its own position.
- A line follows an item's rules for parents, so indenting, outdenting and moving a parent work the same whatever the kind. A note's writing is on its pages, so a line under one would show nowhere.
- Sections kept only by order leave nothing to fall out of step when two people move lines offline.
- A turn the household makes in one change keeps the row's place on every device, and lets it refuse a turn that would lose a tick made meanwhile.
- Titles are shown on stickers, on Today, in capture and in Google Calendar, which draw plain text.
- A note or an event shows as a line only while it holds a task, so the list stays one of things to do; the sections at its end still let people find every note and coming event from the space they belong to, without leaving it for the notebook or the Calendar (#810).
- In the new app, lines are what people wrote on the page, in their order. What was made on the calendar was never put there, so it shows apart, and only while it's still ahead.
- `can-items-hold-other-items.md` turned down a depth limit; the list only draws three steps.

**Rejected:**
- A new item kind for text: an item has a title, stickers and a place on Today and in search, which a line of text shouldn't.
- A hidden page for each space holding its text blocks: a list has no page, and blocks belong to groups placed by `x` and `y`.
- Turning as a delete and a create in one push: creates refuse an id used before, and the household couldn't tell a turn from a delete, so it couldn't refuse one that loses a tick.
- Bold and italic in titles: every place that shows a title would have to draw them.
- Sections stored with their lines, or folds synced: more to keep in step, for how one person likes to see a list.
