# What is a sticker?
Decided in #10, #17, #29, #52, #72, #80, #82, #130, #316, #333, #334 and #772

**Applies when:** showing an item on a page, storing or syncing stickers, deciding what tapping or ticking one does, or showing a page to someone who cannot see all of it. Where stickers go is in `what-does-a-stickers-position-mean.md`.

**Answer:**
- **A sticker is a link to an item** (a task, an event or a note) stuck on a page; the item lives in its space, and can have stickers on several pages. A task's sticker shows its title and a checkbox to tick on the page; a note's shows its first page in small. Tapping a sticker opens its item.
- **Hidden stickers:** someone who cannot see the item still sees its sticker, in the same spot and shape, with its contents hidden, such as greyed out or scribbled over. It is never labelled "private".
- **Shape:** each kind has a fixed size set in the apps' code, so a sticker stores its kind, not its size, and a device that cannot see the item still draws its shape.
  - Contents fit the sticker: a long title wraps or is cut short.
  - Sizes can differ by kind of page, and can change; existing stickers take the new size and keep their top-left corner.
  - An event's sticker on a day's timeline runs down to the event's end, never shorter than its kind's size.
  - An app that does not know a kind draws a plain outline of a default size.
  - Turning an item into another kind changes its stickers' kind (`what-is-an-item.md`).
- **A note's snapshot:** devices pull the ink of the first page of each note whose sticker they show, as for a page shown beside the current one, and draw it small; nothing is stored or sent for it. Until that ink arrives, and offline before it ever has, the sticker shows the page without ink, with the note's title under it. A hidden sticker stays scribbled over, since a device cannot pull a page it cannot see.
- **Fields,** in the `stickers` table:
  - `id`: a UUID version 7, made by the placing device, or by the household when it places one.
  - `page_id`; `x`, `y`: its top-left corner in points from the page's top-left; `kind`: `task`, `event` or `note`; `item_id`.
  - `occurrence`: on a day page, the day it shows its item on, as an ISO 8601 date; empty elsewhere.
  - `height`: how far down a day's timeline an event's sticker runs, in points; 0 on every other sticker, meaning its kind's height. Only the household sets it, by the shared rules, wherever it sets `x` and `y`. Members who see the event draw it from the event, in their own time zone.
  - `placed_at`, `placed_by`: the time and member of the change that placed or last moved it, for stacking (`what-is-a-page.md`). When the household places or moves stickers, `placed_at` is its own time. On calendar stickers, `placed_by` is the member whose change, or whose Google calendar, dated the item; on stickers of items moved up from a deleted parent, the member who deleted it.
  - Removed stickers stay as tombstones (`how-do-devices-stay-in-sync.md`).
- **Changes:**
  - `StickerPlace {sticker_id, page_id, x, y, kind, item_id, occurrence}`, on a created page, with the item's kind and its top-left corner on the page. `occurrence` is required on a day page, and must be its day; it is refused elsewhere. Week and month pages take no stickers, and calendar pages take no note stickers.
  - `StickerMove {sticker_id, x, y, occurrence}`, with its top-left corner still on its page. On a day page `occurrence` is its day, or empty to keep it; it is refused elsewhere. The move made last wins, and brings the sticker to the top.
  - `StickerRemove {sticker_id}` peels it off, never deleting the item. A task's sticker on its parent note's first page stays until the task is deleted, moved to another space or put elsewhere, since that page is where it shows under the note (`can-items-hold-other-items.md`).
- **Who can do what:** everyone who sees a page sees all its stickers. Only someone who can see a sticker's item can place, move or remove it, so nobody reschedules on a calendar page what they cannot see. Nobody can while the item's space is archived.

**Why:**
- One item shown in many places, with one source of truth, keeps every view consistent: ticking a task anywhere ticks it everywhere.
- Hidden stickers keep the page identical for everyone, so shared scribbles stay beside the right sticker, and a playful disguise fits Foyer better than a label.
- A size set by kind lets the design change it without converting stickers.
- An event's `height` is its length, which members who cannot see the event never receive, so the household stores it for them; it is not a size, and devices never send it, so their changes stay as they were.
- A snapshot drawn from the first page's own ink is always current, and adds nothing to store or sync.

**Rejected:**
- For hidden stickers: a gap, which looks unexplained, or a "private" label, which feels too serious.
- Storing each sticker's width and height, to keep exact shapes when sizes change.
- Decorative stickers, such as images or emoji, linked to no item: pages have ink for decoration.
- For the snapshot: a picture the household stores and sends with the note, which means drawing ink in the Worker and lags the writing; or no snapshot.
