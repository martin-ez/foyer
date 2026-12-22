# How is ink stored, and where does it belong?
Decided in #10, #18, #414, #772, #1032 and #1036

**Applies when:** saving, syncing, erasing or exporting ink, adding a way to capture or draw it, or deciding what a stroke belongs to, how it moves or who sees it.

**Answer:**
- **Ink is stored in Foyer's own format, the same on every platform:** each stroke is a brush (tool, colour, size) and a list of samples. Platform formats, such as PencilKit's drawing data, are never stored, and SVG and PNG are only ever made from Foyer's strokes.
- **Ink belongs to a page,** never to a sticker or a text block, and follows its page's rules for who sees it (`what-is-a-page.md`). Only notes and calendar days have pages: a task's or an event's writing is typed in its document (`can-items-hold-other-items.md`). On a week, a stroke inside one day's column goes on that day's page (`what-is-a-page.md`).
- **Position:** a stroke is measured from the page or, when drawn on a typed text block, from that block, so it moves with the block. The block is only a reference point: deleting it leaves the ink where it was on the page.
- **Strokes,** in `strokes`, sent as `foyer.ink.v1.Stroke`:
  - `id`: a UUID version 7 made by the device.
  - `page_id`: its page, which it never leaves.
  - `drawn_at`: when the pen touched down, by the device's clock but no later than the change. Ink stacks with stickers and text by this time (`what-is-a-page.md`).
  - `drawn_by`: the member who drew it.
  - `input`: `pencil`, `finger`, `mouse`, or `stylus` for any other pen. Strokes never change, so it is recorded from the start, for renderers that draw a finger differently.
  - `tool`: `pen`, whose width follows pressure, or `monoline`, of even width. How width follows pressure belongs to the renderer, so it can be tuned without converting ink.
  - `colour`: an opaque sRGB colour, as 0xRRGGBB.
  - `size`: its width in points, more than 0 and at most 100.
  - `samples`: an encoded `foyer.ink.v1.Samples` message. The household stores and sends the device's bytes, decoding them once, to check them, when the stroke is added.
- **Samples:** 1 to 10,000 per stroke, as one packed list of whole numbers per value, each the difference from the one before:
  - x and y, in hundredths of a point from the page's top-left corner;
  - time, in milliseconds from touch-down;
  - force, in thousandths of the device's maximum;
  - altitude (how far the pen leans from flat) and azimuth (which way it points from its tip, from the page's right turning towards its bottom), in hundredths of a degree.
  - Force, altitude and azimuth are left out when the device cannot report them, as for a finger or a mouse. Half a second of handwriting takes under a kilobyte.
- **Changes:** `StrokeAdd {stroke_id, page_id, drawn_at, input, tool, colour, size, samples}`, on a created page; `StrokeErase {stroke_ids[]}`, which erases up to 1,000 whole strokes, such as all those one pass of the eraser crossed.
- **Erasing:** anyone who sees a page can erase any ink on it, as on paper. An erased stroke keeps its row without samples, so a page's pull finds it erased (`how-do-devices-stay-in-sync.md`). Erasing it again has no effect.
- **Deleting:** an item's pages are deleted with it, and so is their ink.

Not built yet: ink positioned from a text block, #42, which also settles what happens to a block's ink when the block flows onto the next page; and erasing part of a stroke, replacing it with the pieces left, #41.

**In the new app** (`how-is-foyer-being-rebuilt-around-documents.md`), ink is stored and never shown:
- **A drawing** is ink that was together on a page, with its size, its paper's guides and what was under it. It belongs to an item, or to a space alone, as a calendar page's ink does, with the day it was written on. Whoever sees the item or the space can have it.
- **Strokes** keep today's format and bytes, and belong to a drawing. Devices hold the drawings, and ask for the strokes.
- **A document with stored ink never counts as empty,** so it stays an item, and a shared space with ink can't be private again.
- **Nothing makes or changes ink** but moving today's into the new store. A drawing is one block of a document, so ink can come back as one.

**Why:**
- The stored format is the costly part of ink to change: changing it means converting every stroke ever drawn. Owning it keeps ink portable across the iPad, phones, the web and future styluses, and lets the renderer change without a migration.
- It keeps every value the pen reports, which handwriting recognition needs, after only PencilKit's light smoothing on the iPad, so Skia draws the points PencilKit drew and the hand-off at pen lift does not jump.
- It holds while ink means handwriting, scribbles and doodles, where "close enough" across devices is fine; artistic brushes would need it revisited.
- Ink is most of what the household stores, and packed differences are about a quarter the size of plain numbers. Storing and sending the same bytes means the household never re-encodes them.
- Colours are opaque because translucent ink darkens where PencilKit's and Skia's copies of a stroke overlap at pen lift (#2).
- One owner keeps visibility and sync simple, and ink attaching to objects unpredictably is a known frustration in other canvas apps.
- Calendar pages are the household's shared board, so anyone can tidy them.

**Rejected:**
- PencilKit's format: Apple-only, opaque, and already smoothed.
- SVG as the stored format: it loses pressure, timing and stroke order, so strokes cannot be redrawn with a better brush or recognised.
- Plain decimal numbers: easier to read, about four times larger.
- The Pencil's raw touches beside PencilKit's points: exact, but Skia would have to smooth them to match PencilKit, risking a visible change at every pen lift.
- Ink owned by stickers: more scope, and unpredictable attachment.
- Ink owned by text blocks: a block only gives a position.
- Erasing only your own ink: everyone's scribbles stay safe, but the shared board stays untidy until each person cleans up.
