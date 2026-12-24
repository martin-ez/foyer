# How is ink stored, and where does it belong?
Decided in #10, #18, #414, #1032, #1036 and #1053

**Applies when:** changing what holds stored ink, such as deleting, moving or sharing it, or exporting ink.

**Answer:** the household keeps the ink written in the paper app, and never shows it.
- **A drawing** is ink that was together on a page, with its size, its paper's guides and what was under it. It belongs to an item, or to a space alone, as a calendar page's ink does, with the day it was written on. Whoever sees the item or the space can have it.
- **Ink is in Foyer's own format:** each stroke belongs to a drawing, and is a brush (tool, colour, size) and a list of samples, as `ink.proto` in `foyer.documents.v1` says. The household stores and sends the bytes the device that drew it made. Devices hold the drawings, and ask for the strokes.
- **A document with stored ink never counts as empty,** so it stays an item, and a shared space with ink can't be private again.
- **Nothing makes or changes ink.** A drawing is one block of a document, so ink can come back as one.

**Why:**
- Owning the format keeps ink portable, and it keeps every value the pen reported.
- Storing and sending the same bytes means the household never re-encodes them, and packed differences are about a quarter the size of plain numbers.

**Rejected:**
- PencilKit's format: Apple-only, opaque, and already smoothed.
- SVG as the stored format: it loses pressure, timing and stroke order.
