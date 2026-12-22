# What is a sticker?
Decided in #10, #17, #29, #52, #72, #80, #82, #130, #316, #333, #334, #772 and #917

**Holds only for today's app.** It's replaced in the new one, which has no stickers (`how-is-foyer-being-rebuilt-around-documents.md`).

**Applies when:** showing an item or a picture on a page, storing or syncing stickers, deciding what tapping or ticking one does, or showing a page to someone who cannot see all of it. Where stickers go is in `what-does-a-stickers-position-mean.md`, and where pictures' files are kept in `where-are-pictures-kept.md`.

**Answer:**
- **A sticker is a link to an item** (a task, an event or a note) stuck on a page; the item lives in its space, and can have stickers on several pages. A task's sticker shows its title and a checkbox to tick on the page; a note's shows its first page in small. Tapping a sticker opens its item.
- **A picture is a sticker linked to no item:** an image picked with the device's own image picker, with a caption, on a note's page only; calendar pages refuse it. Whoever sees the page sees it, and can move it or peel it off.
  - Tapping it opens it large over everything; it shows its thumbnail at once, then its picture.
  - Until the device that stuck it has sent it, only that device shows it, saying it's waiting to send. If the household refuses it, the device drops it and says it couldn't be saved.
  - Undo after peeling it off sticks the same picture back, with its caption, as a new sticker.
- **Hidden stickers:** someone who cannot see the item still sees its sticker, in the same spot and shape, with its contents hidden, such as greyed out or scribbled over. It is never labelled "private".
- **Shape:** each kind has a fixed size set in the apps' code, so a sticker stores its kind, not its size, and a device that cannot see the item still draws its shape.
  - A picture's sticker is 144 points wide, as tall as its picture's shape gives it, between 3:4 and 4:3, with its caption under it; a longer picture is cut to fit on the sticker only.
  - Contents fit the sticker: a long title wraps or is cut short.
  - Sizes can differ by kind of page, and can change; existing stickers take the new size and keep their top-left corner.
  - An event's sticker on a day's timeline runs down to the event's end, never shorter than its kind's size.
  - An app that does not know a kind draws a plain outline of a default size.
  - Turning an item into another kind changes its stickers' kind (`what-is-an-item.md`).
- **A note's snapshot:** devices pull the ink of the first page of each note whose sticker they show, as for a page shown beside the current one, and draw it small; nothing is stored or sent for it. Until that ink arrives, and offline before it ever has, the sticker shows the page without ink, with the note's title under it. A hidden sticker stays scribbled over, since a device cannot pull a page it cannot see.
- **Fields,** in the `stickers` table:
  - `id`: a UUID version 7, made by the placing device, or by the household when it places one.
  - `page_id`; `x`, `y`: its top-left corner in points from the page's top-left; `kind`: `task`, `event`, `note` or `image`; `item_id`, empty on a picture's.
  - `image_id`, `caption`: a picture's image and its caption, trimmed and at most 500 characters; `image_width`, `image_height`: its picture's size in pixels, which the household copies from the files uploaded. Empty or 0 on every other sticker. One sticker shows an image at a time.
  - `occurrence`: on a day page, the day it shows its item on, as an ISO 8601 date; empty elsewhere.
  - `height`: how far down a day's timeline an event's sticker runs, in points; 0 on every other sticker, meaning its kind's height. Only the household sets it, by the shared rules, wherever it sets `x` and `y`. Members who see the event draw it from the event, in their own time zone.
  - `placed_at`, `placed_by`: the time and member of the change that placed or last moved it, for stacking (`what-is-a-page.md`). When the household places or moves stickers, `placed_at` is its own time. On calendar stickers, `placed_by` is the member whose change, or whose Google calendar, dated the item; on stickers of items moved up from a deleted parent, the member who deleted it.
  - Removed stickers stay as tombstones (`how-do-devices-stay-in-sync.md`).
- **Changes:**
  - `StickerPlace {sticker_id, page_id, x, y, kind, item_id, occurrence, image_id, caption}`, on a created page, with the item's kind and its top-left corner on the page. `occurrence` is required on a day page, and must be its day; it is refused elsewhere. Week and month pages take no stickers, and calendar pages take no note stickers.
  - A picture's has kind `IMAGE`, no item and no day, and is refused unless its image was uploaded for that note's page and no other sticker shows it. Its device uploads the image's files first (`where-are-pictures-kept.md`), then sends it.
  - `StickerMove {sticker_id, x, y, occurrence}`, with its top-left corner still on its page. On a day page `occurrence` is its day, or empty to keep it; it is refused elsewhere. The move made last wins, and brings the sticker to the top.
  - `StickerRemove {sticker_id}` peels it off, never deleting the item. A task's sticker on its parent note's first page stays until the task is deleted, moved to another space or put elsewhere, since that page is where it shows under the note (`can-items-hold-other-items.md`).
- **Who can do what:** everyone who sees a page sees all its stickers. Only someone who can see a sticker's item can place, move or remove it, so nobody reschedules on a calendar page what they cannot see. Nobody can while the item's space is archived, or for a picture, the page's space.

**Why:**
- One item shown in many places, with one source of truth, keeps every view consistent: ticking a task anywhere ticks it everywhere.
- Hidden stickers keep the page identical for everyone, so shared scribbles stay beside the right sticker, and a playful disguise fits Foyer better than a label.
- A size set by kind lets the design change it without converting stickers.
- An event's `height` is its length, which members who cannot see the event never receive, so the household stores it for them; it is not a size, and devices never send it, so their changes stay as they were.
- A snapshot drawn from the first page's own ink is always current, and adds nothing to store or sync.
- A household keeps photos of what it plans, such as a garden bed or a room, beside its notes, and a photo has no item to link to. A picture's size set by the app, from its shape, lets the design change it as it does other kinds'.

**Rejected:**
- For hidden stickers: a gap, which looks unexplained, or a "private" label, which feels too serious.
- Storing each sticker's width and height, to keep exact shapes when sizes change.
- For pictures: on calendar pages, which show what happens rather than what it looks like; a size stored with each sticker, or chosen by whoever sticks it.
- For the snapshot: a picture the household stores and sends with the note, which means drawing ink in the Worker and lags the writing; or no snapshot.
