# When does what people see change?
Decided in #358 and #336

**Applies when:** designing or building anything that changes where someone is in Foyer, such as opening or closing a view, an item, a notebook or a sheet, or moving between cards, days or pages, and showing changes that arrive from other devices or members.

**Answer:** Where someone is changes only when they act to change it, and every change of place is animated, so they see where things came from and where they went.
- **Opening lays things in front, rather than replacing them.** An item's page, a note's notebook and a sheet open as a layer in front of the view, which stays as it was underneath, and closing brings the view back exactly as it was. Something opened from inside a layer opens on top of it, and closing it goes back to the layer below. On a wide screen the layer is the page itself, as tall as the screen allows; on a phone it rises from the bottom at the full width. The page is the layer, with no sheet or frame around it.
- **Nothing moves on its own.** Changes from other devices and members show in place, without moving the view, the page or the list under someone's finger: a task ticked elsewhere stays crossed out on Today until Today is left. A view or a notebook that's already open stays where it is; where it opens is worked out only when someone opens it.
- **Coming back to Foyer** while it's still running, after switching away, shows exactly what was left: the view, the page and any layers. Nothing is stored for it, so once the app has been closed, by the person or by iOS, it starts on the Calendar on today (#336). On the web, the address is the place: reloading keeps it, and opening Foyer's address starts on the Calendar on today.
- **Gestures follow the fingers** in every frame. Zooming, and spreading a page to the whole width, stay wherever the fingers leave them, with no snapping. A gesture that takes someone somewhere else, such as pulling a view into its card or pulling a layer down, goes once it's pulled far enough, and springs back if let go early.
- **Every change of place is animated** from where it starts to where it ends: a layer grows out of the sticker or row that opened it and shrinks back into it, a view shrinks into its card and grows out of it, and a page turns under the finger.

Not built yet: the design milestone's views and moves build this, starting with #358 (layers) and #361 (the whole width).

**Why:** Foyer is a household's shared paper, which people glance at, put down and come back to. If what they see changes without them asking, they lose their place, and in a shared household someone else's change would move things under their finger. Seeing where something came from and where it went keeps people oriented without labels or back buttons.

**Rejected:**
- Opening an item in the place of the page it was opened from, with a way back to that page, which takes people away from where they were.
- A sheet holding the item's page on a phone, which puts a container inside a container.
- Snapping a page to its fitted size or to the whole width once the fingers lift.
