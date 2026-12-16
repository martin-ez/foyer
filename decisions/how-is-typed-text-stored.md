# How is typed text stored and laid out?
Decided in #10, #30, #51, #334, #523 and #764

**Applies when:** storing, syncing, editing or drawing typed text on a page, or deciding what happens when two people edit the same text.

**Answer:**
- **Typed text is Notion-style blocks** (paragraphs, headings, lists) stored as Markdown, inside text groups. Each group has its own place and width on the page, and its blocks flow down from its top. A page can hold several groups, which people move, split and join. Text starts top-left with normal margins, like a document. There are no columns, databases or other complex layouts.
- **Where text belongs:** to its page, as ink does. Every page can hold it: note pages, body pages and calendar pages. Everyone who sees a page sees and can change its text; on calendar pages, the whole household. On a week, text typed in a day's column goes on that day's page (`what-is-a-page.md`). Devices hold all the text they can see, as for items, not page by page as for ink. An item's text is deleted with it, and moves with it to another space.
- **Text groups,** in `text_groups`, sent as `foyer.text.v1.TextGroup`:
  - `id`: a UUID version 7 made by the device.
  - `page_id`: its page, which it never leaves.
  - `x`, `y`: its top-left corner in page points. `width`: in points, at most the page's, which its text wraps within. Height comes from laying out its text, identical everywhere, so it is not stored.
  - `placed_at`, `placed_by`: the time and member of the change that made or last moved it, for stacking (`what-is-a-page.md`).
  - `created_by`, `created_at`.
- **Text blocks,** in `text_blocks`, sent as `foyer.text.v1.TextBlock`:
  - `id`: a UUID version 7 made by the device. Locks and ink that follows text refer to it.
  - `group_id` and `order`, changed together as one value. `order` is up to 1,000 characters of 0-9, A-Z and a-z, never ending in 0, so another always fits between two and adding a block renumbers nothing. Blocks sort by `order` character by character, then by id.
  - `markdown`: the block as one line, at most 10,000 Unicode code points:
    - its type as Markdown's prefix: none for a paragraph, `# `, `## ` or `### ` for headings, `- ` for a bullet, `1. ` for a numbered item, after two spaces per level of nesting. Numbers are drawn, not stored, so adding one renumbers nothing;
    - inside, only `**bold**`, `*italic*` and `***both***`, each styled stretch marked on its own;
    - every other character Markdown would read as more is escaped with a backslash, so it reads as typed.
  - The household refuses Markdown it would not write that way, and line breaks: each paragraph is its own block.
  - `created_by`, `created_at`.
- **Changes:** `TextGroupCreate` (pushed with the group's first block, on a created page), `TextGroupMove` (brings it to the top), `TextGroupResize`, `TextGroupDelete` (with its blocks), `TextBlockCreate`, `TextBlockEdit`, `TextBlockDelete`, and `TextBlockMove` (within its group or to another on the page). Splitting a group is a new group and block moves; joining two is block moves and deleting the empty group, in one push. A group's place, its width, a block's group and order, and a block's text each keep the time and id of the change that last set them, and the change made last wins (`how-do-devices-stay-in-sync.md`).
- **Editing:**
  - A device sends a block's text after a one-second pause in typing, and when the person leaves the block, not on every key.
  - Text is read-only while the device is not up to date with the household.
  - A block is locked while someone edits it: nobody else can change it until the lock is released. A lock expires after a short silence, so a disconnected device cannot hold it. Others see that someone is writing there. Locks are per block, so two people can edit different blocks of one group.
  - A group that grows past the page's bottom is cut off there and marked; people move, narrow or split it.
- **Drawing:**
  - Text keeps its size on the page, like paper, and people zoom to read it. It ignores the system's text size, which would break identical layout. A screen reader reads each group through an accessibility element over it.
  - Skia lays text out once, in page points, and only scales the drawing to zoom (#3).
  - Text sits on rows as far apart as a notebook page's guides, 18 points, on every page and on blank paper too. Each line takes whole rows, two for a first or second heading and one for anything else, with its baseline on the guide at their foot, and blocks have no space of their own between them. On a page printed with a notebook's guides, new text starts at the left margin and runs to the right one, and a group moved or narrowed lands on the guides' rows and columns, never past the margin. The rows decide layout only: nothing stored changed when they came in, so text already typed moved onto them and ink beside it stayed where it was.
  - Text is drawn in IBM Plex Sans and emoji in Noto Color Emoji, both bundled with the apps (emoji loaded only when a page has some) and under the SIL Open Font License, so emoji lay out the same everywhere. Which fonts is a design choice.

Not built yet: locks, #51. Until then, the edit made last wins on a whole block.

**Why:**
- Markdown keeps text simple and portable, and blocks make switching a line's type easy.
- Groups placed on the page keep text as tangible as everything else, and let ink over a block stay with it.
- Text must lay out identically everywhere, so ink stays aligned with it.
- Text on the paper's own rows lines up with the guides and with ink written beside it, as on paper. Households held little typed text when the rows came in, so moving it once cost less than storing each block's spacing.
- Orders that fit between each other let two offline devices add blocks without renumbering.
- Escaping keeps text as typed, and one way of writing each block lets the household check it.
- Text is small, so holding all of it lets notes and search work without opening each page.
- Every message counts against the free plan's daily requests, so typing is sent on a pause.
- Merging simultaneous edits to the same text is the hard part of collaborative editing; for a household, locks avoid it at almost no cost.

**Rejected:**
- A flowing, scrolling document with ink on top: ink drifts from the text it refers to.
- Notion's columns and databases: complexity Foyer does not need.
- Integer block numbers: inserting renumbers the rest, and offline inserts clash.
- Sending text on every key.
- Following the system's text size.
- Keeping the spacing text was typed with, block by block, when the rows came in: it would have to be stored for every block.
- The system's emoji fonts, which differ between the iPad and the web and change line breaks (#3).
- Merging concurrent edits (operational transformation or a text CRDT): complex.
- The edit made last wins on a whole block, for good: it silently loses someone's text.
