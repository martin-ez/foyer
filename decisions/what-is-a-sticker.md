# What is a sticker?
Decided in #10, #17, #82, #130, #80, #27, #152, #72, #29, #52, #333 and #334

**Applies when:** showing an item on a page, placing, moving or removing stickers, storing or syncing them, deciding what tapping or ticking something on a page does, or showing a page to someone who can't see everything on it.

**Answer:** Something stuck on a page. Every sticker is a link to an item (a task, event or note) that lives in its space, and the same item can appear as stickers on several pages. A task sticker shows its title and a checkbox you can tick right on the page; a note sticker shows a thumbnail of the note. Tapping a sticker opens the item's full view.

Someone who can't see an item still sees its sticker, in the same spot and with the same shape, but with its contents hidden (for example greyed out or scribbled over). It is never labelled "private".

- **Shape:** each kind of sticker has a fixed size, set in the apps' code, so a sticker stores its kind but not its size.
  - A device that can't see the item still draws the right shape. Turning an item into another kind changes its stickers' kind. A task turned into a note comes off the calendar's pages; one turned into an event keeps its calendar stickers, on the event's days. Its stickers on other free pages stay (`what-is-an-item.md`).
  - Contents fit the sticker: a long title wraps or is cut short.
  - Sizes can differ by kind of page and can change in the design milestone. Existing stickers then take the new size and keep their top-left corner.
  - An event's sticker on a day page's timeline also runs down to the event's end, never shorter than its kind's size (`what-does-a-stickers-position-mean.md`).
  - An app that doesn't know a kind yet draws a plain outline of a default size.
- **Stacking:** things on a page stack by when they were placed or last moved, by the device's clock, with equal times settled by id (`what-is-a-page.md`).
- **Fields,** in the household's `stickers` table: `id`, a UUID version 7 made by the device that places it, or by the household when it places one itself; `page_id`; `x` and `y`, its top-left corner in points from the page's top-left; `kind`, `task`, `event` or `note`; `item_id`; `occurrence`, the day it shows its item on, as a plain ISO 8601 date, on a day page, and empty on every other page; `height`, how far down a day page's timeline an event's sticker runs, in points, and 0 on every other sticker, for its kind's own height; `placed_at` and `placed_by`, the time and member of the change that placed or last moved it. When the household places or moves stickers itself, `placed_at` is the household's time. Only the household sets `height`, with the shared rules, wherever it sets `x` and `y`; members who can see the event draw it from the event instead, in their own time zone. For an item's calendar stickers, `placed_by` is the member whose change, or whose Google calendar, dated the item. For an item it moved up because its parent was deleted, it's the member who deleted the parent. Removed stickers stay as tombstones (`how-do-devices-stay-in-sync.md`).
- **Changes:**
  - `StickerPlace {sticker_id, page_id, x, y, kind, item_id, occurrence}`, on a page that has been created, with its top-left corner on the page and its kind its item's. `occurrence` is required on a day page, and must be its day; it's refused on any other page. Week and month pages take no stickers: they go on their day's page. A note's sticker is refused on calendar pages. Spaces have no pages to stick on (`what-is-a-page.md`).
  - `StickerMove {sticker_id, x, y, occurrence}`, within its page. On a day page, `occurrence` is its day, or empty to keep it; it's refused on any other page. The move made last wins, by the device's clock, and brings the sticker to the top.
  - `StickerRemove {sticker_id}` peels it off. Removing an item's sticker never deletes the item. A task's sticker on its parent's body page, when it's under another item, stays until the task is deleted, moved to another space or put somewhere else, because that page is its list (`can-items-hold-other-items.md`).
- **Who can do what:** everyone who can see a page sees all its stickers. Only someone who can see a sticker's item can place, move or remove it, so on a calendar page nobody can reschedule what they can't see. Nobody can while its item's space is archived (`who-can-see-what.md`).
- **Placing automatically:** when an item is put under another, its device places its sticker in the next free spot on the parent's body page: at the left margin, below the lowest sticker on the page. Each kind of page sets its own rules on top. The devices and the household share these rules.
  - When an item is deleted with items still under it that its device didn't move, such as one added offline on another device, the household moves them up and places their stickers on the new parent's body page itself, by the same rules and in the same change, so devices never have to notice a missing sticker. Moved up to the top of the space, they go to the end of its list, with no sticker.

Until #316 is built, a note's sticker shows the note's title.

**Why:** One object shown in many places, with its source of truth elsewhere, keeps every view consistent: ticking a task anywhere ticks it everywhere. Hidden stickers keep the page identical for everyone, so shared scribbles stay next to the right sticker, and hiding them playfully fits Foyer better than a formal label. A size set by kind lets the design change it without converting stickers, and the kind stored with each sticker lets a device that can't see the item still draw its shape. An event's `height` is its length on the page, which members who can't see the event never receive, so the household stores it for them; it's no size of the sticker's, and devices never send it, so their changes stay as they were.

**Rejected:**
- For hidden stickers: leaving a gap, which looks unexplained, or a "private" label, which feels too serious.
- Storing each sticker's width and height, which would keep exact shapes when sizes change. Only an event's sticker on a day page stores how far it runs, which is its length, not its size.
- A task's sticker on its own space's page, the space's main view, which the design replaced with the space's list (`how-do-tasks-work.md`).
- Decorative stickers, such as images or emoji, not linked to any item. Pages have ink for decoration, so stickers stay links to items.
