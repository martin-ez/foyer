# What is an item?
Decided in #21, #26, #28, #29, #52, #59, #60, #80, #129, #334, #335, #753, #772, #876, #1032, #1036, #1037 and #1053

**Applies when:** storing, syncing or changing anything people make, adding a field to it, or turning text into an item or back.

**Answer:** there's one kind of item, `foyer.documents.v1.Item`.
- **What it is is set on it.** Whether it's a task, when it is, how it repeats and its icon are values, so nothing turns into another kind. A budget item is an item in the Budget with a kind and an amount (`how-does-the-budget-work.md`), and a space is an item without a parent (`what-is-a-space-and-who-can-see-it.md`).
- **Each is a document,** which holds the lines and items whose parent it is (`can-items-hold-other-items.md`). It has no description: its words are the lines in it (`how-is-typed-text-stored.md`).
- **A title** is plain text, trimmed, at most 500 Unicode code points, and can be empty.
- **When** is one value: a start, and an end or none, each a day or a day and a time (`how-are-dates-and-times-stored.md`). An item with a date can have no `position`: it belongs to its document without being a row of it, as something added on the calendar does.
- **`position`** is its place among the lines and items beside it. It uses 0-9, A-Z and a-z, never ends in 0, and sorts as text, as a fractional index: `VV` goes between `V` and `W`, so moving an item changes only its own position. Equal positions sort by id.
- **A tick** is a row of its own, for one occurrence of a repeating task (`how-do-tasks-work.md`).
- **Something that repeats is one item.** A date moved or skipped on its own is a row, `Occurrence {item_id, occurrence, when, skipped}`, named by the day the rule falls on. The change made to it last wins, and it reaches whoever sees the item. `OccurrenceSet` with neither `when` nor `skipped` puts the date back.
- **One date made an item of its own** keeps the item it's from in `series_id` and its day in `occurrence`. The household skips that day in the series, refuses a second item for it, and doesn't let it repeat. It outlives the series.
- **Conflicts:** each value keeps the time and id of the change that last set it, and the change made last wins value by value (`how-do-devices-stay-in-sync.md`).
- **A line and an item share their ids.** A line made an item keeps its id, place, and who made it and when, and so does an item turned back into text. A change to an item that has turned back into text makes it the item again, as does putting something in it or linking to it, so nothing a person did is lost to a turn they hadn't seen.
- **Turning an item back into text:** once a person leaves an item with nothing in it, their device asks, and the household decides, since only it knows of links from spaces they can't see. It does nothing, without saying so, for a task, a space or a budget item, and for one with a date, an icon, past ticks, stored ink, anything in it, or a link to it. An item without a title is deleted.

**Why:**
- Tasks, notes and events each had rules of their own, and one that became another couldn't turn back. As one kind of thing, any of them can hold text, be ticked, have a date and turn back.
- A time for each value lets two people edit different ones offline without undoing each other.
- A turn the household makes in one change keeps the row's place on every device, and lets it refuse a turn that would lose a tick made meanwhile.

**Rejected:**
- A kind for each item, or a table for each kind: turning one would copy it under a new id and move what it holds.
- A description beside its document (#772): the same words would have two places.
- Titles without a limit: a very long one fails to save with an unclear reason.
- Bold and italic in titles: every place that shows a title would have to draw them.
