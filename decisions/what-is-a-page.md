# What is a page?
Decided in #10, #16, #17, #23, #24, #29, #30, #40, #64, #80, #327, #333, #334, #335, #345, #414, #523, #770 and #772

**Holds only for today's app.** It's replaced in the new one, which has no pages (`how-is-foyer-being-rebuilt-around-documents.md`).

**Applies when:** building any view people write on, storing or syncing pages, placing anything on a page, or choosing a page's size or guides.

**Answer:**
- **A page is a sheet of paper with a fixed shape,** where everything in Foyer happens: calendar pages (month, week and day) and notes' pages, which make up the notebooks. It never stretches, and looks the same on every device, so ink and stickers land in the same place everywhere. A long note gets more pages. Zoom and moving between pages are in `how-do-people-move-around-foyer.md`.
- **Stacking:** things stack in the order they were placed, as on paper, and a move brings a thing to the top. The order is by the time each thing was placed or last moved, by the device's clock, with equal times settled by id: `placed_at` for stickers and text groups, `drawn_at` for strokes. All store the same kind of time, so stacking them together needs no conversion. The eraser removes only ink.
- **Sizes:** A4 portrait, 595.28 × 841.89 points, except:
  - **A week page:** seven columns of 270 points (a day page's left column), 10 points apart, and a band of 200 points below: 1950 × 1041.89 points.
  - **A month page:** seven squares of 240 × 150 points across, 8 points apart, and a row for each week the month touches (four to six): 1728 points wide, 782 tall for five rows.
  - Each page stores its width and height, set when it is made and never changed.
- **Positions** are decimal numbers in points (1/72 inch) from the page's top-left corner, with y down. Stored positions keep at least a hundredth of a point.
- **Calendar pages take no typed text,** only ink and, on day pages, stickers. The household refuses a text group or block made on a month, week or day page. Text typed on one before #770 stays drawn where it is, and the app shows it read-only.
- **Week and month pages** hold only their own ink, no stickers. Their views draw their days under it, from the day pages (`what-does-a-stickers-position-mean.md`).
  - A week shows each day page's left column in that day's column: its stickers, its ink and its text, laid out as on the day page and stacked with the week's ink and text by when each was placed. All are cut off at the column's edges.
  - A stroke wholly inside one day's column goes on that day's page, at the same spot of its left column, so it shows wherever the day does. Any other stroke is the week's.
  - The eraser on a week erases any ink it crosses, the days' or the week's.
- **Owner:** each page belongs to one thing, which decides who sees it, its ink and its text.
  - **Calendar pages:** every member (`what-is-a-space-and-who-can-see-it.md`). They are never deleted.
  - **Item pages:** only notes have pages, one or more, which follow the note's space and are deleted with it. The first holds the stickers of the note's children (`can-items-hold-other-items.md`). Tasks and events have none: they open as their document, and the household refuses a page for one.
  - **Spaces have no pages.** The household refuses a `space:` page, as any unknown kind.
- **A note's pages:** the first page always comes first, holds the stickers of the note's children, and cannot be deleted. "Add a page" adds an A4 portrait page at the end. Added pages follow the first page in id order, which is the order they were added. Two people who add a page offline get two pages.
- **Guides:** an item's page prints `blank`, `dots`, `grid` or `lines` under its ink, stored for each page.
  - A new page takes the guides of the page before it in its notebook: a note's added page follows the note's last page, and a fresh note's first page follows the notebook's last page. A task turned into a note gets its first page as a fresh note does. An empty notebook's first page, and pages made before guides existed, are blank.
  - A change of guides moves nothing and does not change `changed_at`. Anyone who sees the page can change them, and the change made last wins.
  - Calendar pages keep their printed layouts: the household stores their guides as `blank`, ignores guides sent for them, and refuses a change.
  - An unknown value, or none, is drawn blank. Spacing and margins follow the design's Notebook paper board.
- **Ids:**
  - Calendar pages: `month:2026-11`, `week:2026-11-16` (named by its Monday) and `day:2026-11-14` (`how-are-dates-and-times-stored.md`). Weeks start on Monday, as in ISO 8601, for every household; a week page named by another day is refused.
  - A note's first page: `item:<item id>`.
  - A note's added page: a UUID version 7 made by the device, with `kind` `item` and the note as `item_id`.
- **Storage:** the `pages` table holds `id`, `kind` (`month`, `week`, `day` or `item`), `item_id` for item pages, `width`, `height`, `created_by`, `created_at`, `changed_at`, and `guides` with `guides_at` and `guides_change_id`. `Page`'s `space_id` and `number`, and `PAGE_KIND_SPACE`, are reserved from when spaces had pages.
- **`changed_at`** is when the page's ink, text or stickers last changed, by the household's clock, and empty until something is on it. It is sent in `Page`.
  - Any member's change counts: a stroke added or erased; text added, edited, moved, resized or deleted; a sticker placed, moved or removed.
  - The page's creation does not count, nor changes the household makes alone, such as calendar stickers it lays out or removes.
  - The household moves it on only when five minutes have passed since the last time, to keep the connection quiet while someone writes. Five minutes late is enough to tell today from yesterday, and which page changed last.
- **Changes:**
  - `PageCreate`: sent when a device first puts something on a page, so an empty page viewed creates nothing; and when someone adds a page to a note. A fresh note's page keeps its guides on the device until something is on it, since creating it makes the note.
    - Creating a page that exists, or was deleted, has no effect. So two devices that create the same calendar page, or a note's first page, offline write on one page.
    - It accepts a note's first page (named by the note) and added pages (a new id). The household refuses any page for a task or an event, or one named by another note's page id.
    - It carries an item page's guides, and `Page` carries them back. Offline, the first `PageCreate` to arrive sets them. An unknown value, or none, is stored as `blank`.
  - `PageSetGuides {page_id, guides}`, refused on calendar pages and for unknown values.
  - `PageDelete {page_id}` deletes a note's added page with its ink, text and stickers, leaving tombstones. Anyone who sees the note can do it. Refused on a note's first page and on other kinds of page. The app asks first when the page holds something.
  - Devices receive the pages they see as `Page`, and a page's ink when they open it (`how-do-devices-stay-in-sync.md`).


**Why:**
- Foyer should feel tangible, like a planner and a notebook. A fixed shape keeps scribbles in place on every device and at every zoom, and the messy, layered look is part of the fun.
- Paper sizes and points keep handwriting at its real size. Text is sized in points too.
- Week and month pages take the size of the days they show under their ink, not a paper size.
- A size stored with each page lets an older app draw a size added after it was built.
- A week's columns are its days' own left columns, so writing in one belongs to that day. A stroke that leaves the column cannot belong to one day without being cut off.
- What's planned on a day is its tasks and events, and their words are typed in their documents. Without typing, a tap and a double tap on a Calendar page are free to add and stick, and the Calendar needs no tools of its own (#770).
- One owner for each page gives one rule for who sees it.
- A task's or an event's writing is typed in its document, as a space's list is, so only notes need pages (#772).
- Guides stored with the page look the same for everyone. Taking the previous page's guides keeps a notebook's paper the same without choosing it again.
- Stacking by the device's clock follows the real order, also offline, and sync already keeps that time.
- A fixed first weekday names every week page the same way, so no week page ever moves.
- Devices name calendar pages and a note's first page without the household, so offline writing on the same day or note lands on one page, and people can share a page before anything is on it.
- Ids made by devices let two people who add a page offline each keep their writing. Id order needs no order field; one added later, to insert or reorder pages, can be filled from the ids. A note's first page, named by the note, gives its children one page that nobody can delete.

**Rejected:**
- Body pages for tasks and events, taking ink, as before #772: what's under a task is typed and planned, and a note holds drawings.
- An infinite canvas, where people get lost; pages that grow with their content, which moves ink.
- A3 for months and weeks: a month's day would be about 60 × 45 mm. A2 months with A3 weeks. A2 landscape for both, like a wall planner: ink would not line up with the days drawn under it.
- Millimetres (conversions for text and PDF), a 0-to-1 range (stretches ink on other shapes), screen pixels (differ by device).
- A stored size name, such as `A4`, which an older app cannot draw once a size is added.
- Space pages as each space's main view, with tasks as stickers: the design shows a list with a notebook beside it.
- Loose pages in a space, on no item: another kind of thing with its own rules.
- Guides for each device or person: the same page would look different to different people.
- Stacking by change number, which puts offline work on top when it syncs; or by a layer number, which two offline devices could both claim.
- Weeks from Sunday, or a household setting for the first weekday, which would move existing week pages.
- UUIDs for calendar pages, or for a note's first page made when first written on: two offline devices would make two copies.
- A note's added pages numbered after the first: two offline devices would write on one page.
- A stroke on a week going to the day where it starts, even past the column: the rest of it is left loose (#414).
- Everything on a week staying the week's, with the days' ink and text under it only to look at (#414, #523): a note about a day stays off the day's page.
- Typed text on Calendar pages, as before #770, with text typed in a week's day column going on that day's page (#523): a tap on a day page could not both put the caret and add or open what's planned there.
