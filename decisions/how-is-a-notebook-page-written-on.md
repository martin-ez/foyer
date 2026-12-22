# How is a notebook page written on?
Decided in #762, #763, #770, #823 and #917

**Holds only for today's app.** It's replaced in the new one, which has no notebooks (`how-is-foyer-being-rebuilt-around-documents.md`).

**Applies when:** changing what a finger, a mouse, a pen or a keyboard does on a notebook page or a Calendar day page, or putting controls on or around one.

**Answer:**
- **Which pages:** every note's page, in its notebook or just captured (`how-does-capture-work.md`). A Calendar day page is written on the same way, but takes no typed text (`what-is-a-page.md`): a tap on its empty paper does nothing, and a double tap sticks what tapping a day offers (`what-does-a-stickers-position-mean.md`). A week and a month keep a finger's double tap for their zoom steps (`how-do-people-move-around-foyer.md`).
- **No toolbar:** what touches the page decides what it does. The page's bar holds only where the page is, ‹ ›, Add page and ⋯.
- **A finger never draws ink.** A tap on the paper puts the caret at the margin of the guide row it falls on, and nothing is made until something is typed. A tap elsewhere finishes what was typed and puts the caret there. A tap on a sticker opens it, a swipe turns the page and a pinch zooms.
- **A double tap sticks something** on the page: a blank sticker lands where it was tapped, and becomes an item the member sees, or a new task, note or event made with its words. A line typed as a task, or `/` then Stick something, turns into a blank sticker too.
  - On a note's page its list always ends, under a line, with **An image…**, which opens the device's own picker for one picture: the system's photo picker on the iPad, a file dialog on a computer. The blank sticker becomes the picture where it lies, captioned with its words. Cancelling leaves the blank sticker as it was.
- **Holding a sticker or typed text lifts it,** so a swipe that starts on one still turns the page.
- **A tap on a picture's sticker opens it large,** grown out of the sticker over everything, which a spread or a double tap zooms and a drag pans. A swipe down, a tap beside it, its ✕ or Escape shrinks it back.
- **Dropping a sticker off the page takes it off:** let go on the desk around the page, or at the screen's edge, it peels off, and a message says so with Undo, which sticks it again where it was. An item's sticker on the first page of the note it's under is its place there, so it springs back instead, and the item leaves the note from its details.
- **A mouse** clicks for the caret, as a finger taps, and never draws either. Over a line of typed text, its margin handle shows. Not built yet for text that isn't being typed in: #804.
- **A keyboard** types where the caret is, with the same typing tools as a list's lines. Escape finishes.
- **Only the Apple Pencil, or a pen on the web, writes ink** (`which-tools-does-a-pen-offer-and-when-do-they-show.md`). Phones only type and stick, and show everyone's ink.
- **Ink already written with a finger stays.**

**Why:**
- A tap that could mean ink or the caret needs a mode to tell them apart, and a mode needs a toolbar. With a finger that never draws, a tap always means the caret and a double tap a sticker, so a page needs no tools, and a control shows only where someone is working.
- Typing tools and gestures that are the same on a page and in a list are learned once and built once.
- Every page that takes ink working the same way is learned once: a captured note is the note it will be in its notebook, and a day is a page of the Calendar's notebook (#770). Spreading on a week or a month opens a day, so their zoom steps need the double tap.
- A pen already writes on the web with its own palette, so a mouse has no need to draw.
- A picture is picked as every other app on the device picks one, and taking the blank sticker's place and words makes it one more thing a sticker becomes rather than a mode of its own.
- Peeling a sticker off with the hand that lifted it is how paper works, and needs no menu or panel. Undo puts back one let go off the page by mistake. An item's place under its note is what shows it's under it, so only taking it out of the note takes it off (`can-items-hold-other-items.md`).

**Rejected:**
- A finger or a mouse drawing ink, with the tool chosen in the page's bar: a toolbar on every page, and a tap that means something different with each tool.
- Add text in the page's bar, then a tap where the text goes: two steps for what a page is most often used for.
- Taking a sticker off with "Take a sticker off" in the `/` menu, listing the page's stickers, or with "Take off this page" in the menu of its item opened from it: both further from the sticker than lifting it.
