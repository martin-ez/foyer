# Which tools does a pen offer, and when do they show?
Decided in #761

**Holds only for today's app.** It's replaced in the new one, which keeps ink but has no pen (`how-is-foyer-being-rebuilt-around-documents.md`).

**Applies when:** changing what the Apple Pencil or another pen can choose to write with, where people choose it, when those controls show, or which iPads Foyer runs on.

**Answer:**
- **The tools:** the pen, whose width follows pressure, in black, blue or red; the even line; and the eraser. There's no colour wheel, so ink is only ever written in those three colours. Ink already written in another colour keeps it.
- **On the iPad,** they're in iPadOS's own palette (`PKToolPicker`), holding only those tools. It shows over a page while one is open, and leaves when the page closes. People can move it or tuck it into a corner, and the iPad keeps where. The Pencil's double tap and a Pencil Pro's squeeze do what the person chose in Settings, such as swapping to the eraser or opening the palette at the tip.
- **Which iPads:** the iPad app needs iPadOS 18, the first that lets an app choose the palette's tools.
- **Only once a pen is seen:** a device that has never seen a pen shows no ink controls at all. It learns of one from the pen itself: its first touch on a page, or on iPads that sense it, the Pencil hovering over one. It remembers that until 30 days pass without a pen touching a page. What it remembers stays on that device and is never synced.
- **On the web,** a pen, such as a drawing tablet's or a touch screen's, writes on a page from its first touch, as the Pencil does, and Foyer shows its own palette at the page's foot, with the same tools as buttons. The browser remembers the pen as the iPad does.
- **Never on a phone:** phones, and the web app in a phone's layout, show ink but never write it, and show no ink controls.

**Why:**
- A page has no toolbar: what someone writes with decides what the page does, and a control shows only once it's needed. A device with no pen has no use for ink controls, and iPadOS doesn't tell an app whether a Pencil is paired, so only the pen can say it's there.
- iPadOS's palette is what people already know from Notes and other apps: it moves, tucks away, answers the Pencil's double tap and squeeze as Settings say, and opens at the tip, without Foyer copying any of it. iPadOS 18 lets it hold only Foyer's tools; on iPadOS 17 it would show its own full set, colour wheel included.
- Foyer feels like paper, written with the few pens a household keeps: the design draws ink only in black, blue and red, and a colour wheel would fill shared pages with any colour.
- Remembering a pen per device, for a while after its last touch, keeps the palette at hand on an iPad used with a Pencil, without showing it forever on one whose Pencil is gone. Syncing it would show ink controls on devices that have no pen.

**Rejected:**
- Keeping iPadOS 17 with the full system palette: it offers colours and tools Foyer doesn't have.
- Foyer's own tools in the page's bar on the iPad: a toolbar on every page, and two taps to reach the eraser, where the Pencil's own gestures take none.
- A colour wheel: any colour, at the cost of a page written in many.
- Remembering a pen for good, or syncing it to the household's devices.
