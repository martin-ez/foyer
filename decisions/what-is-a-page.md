# What is a page?
Decided in #10, #16, #17, #23, #24, #30, #64, #80, #29, #333, #334, #335, #327 and #361

**Applies when:** building any view people write on, laying things out on a page, storing or syncing pages, positioning anything on a page, or deciding how people move around pages.

**Answer:** A paper-like sheet with a fixed shape, and the unit everything in Foyer happens on: calendar pages (month, week and day), notebook pages and items' body pages. A page never stretches, and it looks the same on every device, so ink and stickers land in the same place everywhere. A long note gets more pages.

Things on a page stack in the order they were added, as on paper: a scribble made after a sticker sits on top of it, and a sticker added after a scribble sits on top of the scribble. Moving something brings it to the top, like peeling it off and sticking it down again. The eraser only removes ink. Until #40 is built, ink is drawn above stickers and text, and text below stickers.

- **Stacking order:** by when each thing was placed or last moved, by the device's clock, with equal times settled by id. A sticker keeps that time as `placed_at`, the time of the change that placed or moved it, and strokes and text store the same time, so stacking them together needs no conversion.

Pinch zooms within a page so people can write in detail. On a wide screen, two fingers zoom a page beside a list out to the whole width and back: as the page grows, its column widens and pushes the list off the view, until the page has the whole width, and spreading further zooms within it; pinching runs the same way back, until the whole page lies beside the list again. The page stays at whatever size the fingers leave it, and the buttons that give it the whole width and bring the list back move it along the same path. Phones have no spread, since a paper lying over the list already has the whole width. Moving between month, week and day pages has its own control. While zooming, everything on a page moves with it as one sheet, in every frame of a pinch, including while the view settles or bounces after it. On the iPad, the page and its ink are one zoomable sheet that iOS moves.

- **Size and unit:**
  - Pages follow paper sizes: A4 portrait, 595.28 × 841.89 points. Week and month pages are the exception, sized at the day page's scale so their ink lines up with the days their views draw under it (`what-does-a-stickers-position-mean.md`):
    - **A week page:** seven columns of 270 points, a day page's left column, with 10 between them, and a band of 200 points below to write in: 1950 × 1041.89 points.
    - **A month page:** seven squares of 240 × 150 points across, 8 apart, and a row for each week the month touches, from four to six: 1728 points wide, and 782 tall for five rows.
  - Each page stores its own width and height, set when it's made and never changed. Another size, or landscape, can be offered later without converting anything (#77).
  - Positions are in points (1/72 of an inch) from the page's top-left corner, with y growing downwards. They are decimal numbers, and stored positions keep at least a hundredth of a point.
- **What a page belongs to,** which decides who sees it and its ink:
  - **Calendar pages:** every member of the household sees them (`who-can-see-what.md`).
  - **Spaces have no pages:** a space shows its tasks as a list (`how-do-tasks-work.md`). The household refuses a `space:` page, as any other unknown kind.
  - **Item pages:** a task or event can have one body page, and a note has one or more. They follow their item's space, and are deleted with it. A body page holds the stickers of the items under its item (`can-items-hold-other-items.md`).
  - **A note's pages:** its first page is always first, holds the stickers of the items under the note, as a body page does, and can't be deleted. "Add a page" adds a page after the last one, A4 portrait like every other page. A note's pages are in this order: its first page, then the added pages by id, so by when they were added. Two people adding a page offline get two pages, each with their own writing. The Notebook flips through them (`what-does-the-notebook-show.md`).
- **Guides:** an item's page prints guides under its ink: `blank`, `dots`, `grid` or `lines`. Each page stores its own, so one note can mix a grid page with lined ones. Calendar pages keep their own printed layouts: the household stores theirs as `blank`, ignores guides sent for them and refuses changing them.
  - **A new page starts with** the guides of the page before it in its notebook, so a note's added page follows the note's last page, and a fresh note's first page follows the notebook's last page. A body page, the first page of an empty notebook, and every page made before pages had guides are blank.
  - **Changing them** moves nothing on the page, since they're printed under the ink, and doesn't count as a change to it for `changed_at`. Anyone who sees the page can change them, except in an archived space, and the change made last wins, by the device's clock.
  - A value an app doesn't know, or none, is drawn blank. How far apart the dots and lines are, and how far short of the page's edges they stop, follow the design's Notebook paper board.
- **Ids:**
  - Calendar pages are named by their kind and date: `month:2026-11`, `week:2026-11-16` (by the week's Monday) and `day:2026-11-14`. Dates are plain ISO 8601 dates, and each device works out "today" from its own clock and time zone (`how-are-dates-and-times-stored.md`).
  - Weeks start on Monday, as ISO 8601 weeks do, for every household. A week page named by any other day is refused.
  - A task's or an event's body page, and a note's first page, are named by their item: `item:<item id>`.
  - Each page added to a note has its own id, a UUID version 7 made by the device, with `kind` `item` and the note as `item_id`.
- **Storing and syncing:**
  - The household stores each page in its `pages` table: `id`, `kind` (`month`, `week`, `day` or `item`), `item_id` for item pages, `width`, `height`, `created_by`, `created_at`, `changed_at`, and `guides`, with `guides_at` and `guides_change_id` to pick the later change. `Page`'s `space_id` and `number`, and its `PAGE_KIND_SPACE`, are reserved, from when spaces had pages.
  - **`changed_at`** is when the page's ink, text or stickers last changed, by the household's clock, empty until something is put on it, and sent in `Page` to everyone who sees the page. Any change to them counts, by anyone: a stroke added or erased, text added, edited, moved, resized or deleted, and a sticker placed, moved or taken off on the page. Creating the page doesn't, nor what the household changes on it by itself, such as calendar stickers it lays out or takes off a deleted item. To keep the connection quiet while someone writes, the household moves it on only when five minutes have passed since it last did, so it's late by up to five minutes, which is enough to tell today from yesterday and which page changed last. A notebook opens on the page changed last today (`what-does-the-notebook-show.md`). Pages from before it was stored took the latest time on what was on them.
  - A device creates a page with `PageCreate` when it first puts something on it, so looking at an empty page creates nothing, a page added to a note when someone adds it, and a body page when someone chooses its guides. A fresh note's page keeps the guides chosen for it until something is put on it, since making it makes the note. Creating a page that already exists has no effect, so two devices that create the same calendar or body page offline write on one page. `PageCreate` accepts a note's first page, named by the note, and its added pages, named by a new id. The household refuses an added page for a task or an event, and one named by the id of another note's page. Making a deleted page again has no effect.
  - `PageCreate` sends an item's page's guides, and `Page` carries them. If two devices make the same page offline with different guides, the first `PageCreate` to reach the household sets them. A value the household doesn't know, or none, is stored as `blank`. `PageSetGuides {page_id, guides}` changes them, and the household refuses it on a calendar page, for a value it doesn't know, and in an archived space.
  - `PageDelete {page_id}` deletes one of a note's added pages, with its ink, text and stickers, leaving tombstones as any deletion does. Anyone who sees the note can, except in an archived space. The household refuses it on a note's first page and on every other kind of page. The app asks first when the page has something on it.
  - Devices receive the pages they can see as `Page` (`how-do-devices-stay-in-sync.md`), and each page's ink when they open it.
  - Zoom and scroll position belong to each device and aren't stored.
  - Calendar pages are never deleted.

**Why:**
- Foyer should feel tangible, like a planner and a notebook. A fixed shape keeps scribbles in the same place on every device and at every zoom level, and the messy, layered look is part of the fun. Pinch belongs to writing, because writing on pages is central. Giving a page the whole width is zooming in on it, so it takes the same gesture rather than one of its own.
- Paper sizes and points keep handwriting at its real size on every device. Week and month pages show the day pages' columns and the days' squares under their own ink, so they take the size of what they show rather than a paper size. Text is already sized in points, and PDF uses them, so exporting a page (#56) needs no conversion.
- A size stored with each page travels with it, so an older app still draws a page of a size added after it was built.
- Each page has one owner, so who sees it follows one rule, as for ink.
- A page must look the same everywhere, so its guides are stored with it rather than chosen on each device or by each person. Starting a page with the guides of the page before it keeps a notebook's paper the same without anyone choosing it again for each page.
- Stacking by the device's clock follows the order things were put down in real life, even on a device that was offline, and it's the time sync already keeps to settle conflicts.
- A fixed first day of the week means every device names a week's page the same way, and no week page ever has to move.
- Every device can name a calendar or body page without asking the household, so writing on the same day offline, or on the same task's body page, lands on one page rather than two copies. People can also be on a page together before anything has been put on it.
- When the page and its ink were separate views on the iPad, they drifted apart while iOS animated the zoom (#2).
- A note's added pages are named by ids the devices make, so two people adding a page offline each keep what they wrote, rather than writing over each other on one page. Ordering them by id needs no order field: inserting a page between two others, or reordering pages, can add one later, filled from the ids. A note's first page is named by the note, like a body page, so the items under the note have one page to go on, which nobody can delete from under them.

**Rejected:**
- Guides kept on each device or for each person, which would draw the same page differently for different people.
- A spread that switches a page beside a list to the whole width only from its fitted size, with a separate zoom after it.
- An infinite canvas, where people get lost. Pages that grow to fit their content, which would move ink out of place. Pinching to move between month, week and day, which clashes with zooming in to write.
- A3 for month and week pages, where a month's day is about 60 × 45 mm. A2 for month pages and A3 for week pages. A2 landscape for both, like a wall planner, whose ink wouldn't line up with the days drawn under it.
- Millimetres, which need converting for text sizes and PDF. A range from 0 to 1 across the page, which would stretch ink on pages of another shape. Screen pixels, which differ between devices.
- Storing a size's name, such as `A4`, which an older app couldn't draw once a new size is added.
- Loose pages in a space, attached to no item, which would be another kind of thing with rules of their own.
- Tasks on a space's page laid out as a list drawn in order, where ink would no longer line up with its task once tasks are added, ticked or reordered.
- Space pages, each space's main view with its tasks as stickers, one below the other, and another page once one filled up. The design shows a space's tasks as a list, with its notebook beside it (`how-do-tasks-work.md`).
- For stacking: the household's change numbers, which put everything made offline on top once it syncs; and a separate layer number, which two devices offline could both claim.
- Weeks starting on Sunday. A household setting for the first day of the week, which would need existing week pages moved whenever it changed.
- UUIDs for calendar pages, where two devices offline would each create their own copy of the same page.
- A UUID for a task's body page, made when something is first put on it. Two devices writing on it offline would make two body pages, and nobody could be on it together until something was put on it.
- A note's added pages numbered after its first page, as space pages were, where two devices adding a page offline would write on one page.
