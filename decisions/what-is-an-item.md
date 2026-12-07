# What is an item?
Decided in #21, #129, #59, #80, #26, #28, #60, #29, #52 and #334

**Applies when:** storing, syncing or changing tasks, events or notes, adding a field or a kind of item, or turning an item into another kind.

**Answer:** A task, an event or a note. Every item lives in one space, which decides who sees and changes it (`who-can-see-what.md`), and can appear as stickers on several pages (`what-is-a-sticker.md`).

- **One table for every kind:** tasks, notes and events are stored in the household's one `items` table, each with its `kind`. Fields only one kind uses are empty for the others.
- **Fields shared by every kind:**
  - `id`: a UUID version 7, made by the device that creates it (`what-does-an-id-look-like.md`).
  - `kind`: `task`, `event` or `note`.
  - `space_id`: the space it lives in.
  - `title`: trimmed, never blank, and at most 500 characters, counted as Unicode code points. The household refuses a change that breaks either rule.
  - `description`: plain text, or empty, and at most 10,000 characters, counted as Unicode code points. Longer writing belongs in a note.
  - `date`: an optional day, as a plain ISO 8601 date with no time and no time zone. An event's is the day it starts in its Google calendar's time zone, which only the household sets (`how-are-dates-and-times-stored.md`). Notes have no date: the household refuses one on a note, in `ItemCreate` and `ItemSetDate`.
  - `created_by` and `created_at`. An event added in Google Calendar has no `created_by`, and Google's time as `created_at`.
- **Nesting:** `parent_id`, the task or note the item is under, or empty at the top of its space (`can-items-hold-other-items.md`).
- **Order:** `position`, where the item goes in its list, among the items beside it in the same space under the same parent (`how-do-tasks-work.md`). It's made of 0-9, A-Z and a-z, never ends in 0, is at most 1,000 characters, and sorts as text, as a fractional index does: `VV` goes between `V` and `W`, so moving one item changes only its own position. Two items with the same position are ordered by id. The household gives a new item a position after every other in its list, and an item moved to another space or put under another item one after every other in its new list. It keeps the change that last set it in `position_at` and `position_change_id`.
- **Fields only tasks use:** `repeat`, the rule a repeating task follows, and `repeat_from`, where its next date comes from, both empty for a task that doesn't repeat (`how-do-tasks-work.md`). A repeating task always has a date.
  - `time`: an optional time of day, with no duration, as an ISO 8601 local time of hours and minutes with no time zone, such as `19:00` (`how-are-dates-and-times-stored.md`). Only a task with a date has one, and clearing the date clears it. It keeps the change that last set it in `time_at` and `time_change_id`, as an event's time does, and clearing the date counts as setting it, so an earlier time sent afterwards has no effect.
- **Fields only events use:** when the event happens, with exactly one of two pairs set: `starts_on` and `ends_on`, plain dates for an all-day event, where `ends_on` is its last day, or `starts_at` and `ends_at`, instants for an event with times. An event never ends before it starts. Its time changes as one value, so it keeps one time and change id (`time_at`, `time_change_id`) for all four.
  - `series_id`: the repeating series in Google Calendar the event is an occurrence of, a UUID version 7 the household makes for each series, the same on all its occurrences, and empty for every other item. Only the household sets it (`where-do-calendar-events-live.md`). The app uses it to say an event repeats and that its series is changed in Google Calendar.
- **Changes to each field never conflict with changes to another:** each field that can change keeps the time and the id of the change that last set it, and the change made last wins for each field (`how-do-devices-stay-in-sync.md`).
- **Changes,** each by anyone who can see the item's space:
  - `ItemCreate {item_id, kind, space_id, title, description, date, starts_on, ends_on, starts_at, ends_at}`, in a space the member sees, at the end of its space's list. The time fields are required for an event and refused for any other kind, and an event's date must be empty. An event can only be created in a space with a Google calendar (`calendar_state` not `none`), so never in the Inbox.
    - **A note** is created as `ItemCreate {kind: note, space_id, title}`, in a space the member picks: the space whose notebook they're in, or, from the whole Notebook, the last space they picked there, which each device keeps for itself, unsynced (`what-does-the-notebook-show.md`). A note shows on a page only as a sticker on its parent's first page, when it's under another item (`can-items-hold-other-items.md`). A new note is titled with the day it was made, in the device's language, such as "Note, 29 November 2026", and opens on its first page, ready to write. People rename it with `ItemSetTitle`.
  - `ItemSetTitle {item_id, title}`, `ItemSetDescription {item_id, description}` and `ItemSetDate {item_id, date}`, where an empty date clears it, except a repeating task's. `ItemSetDate` is refused on an event.
  - `EventSetTime {item_id, starts_on, ends_on, starts_at, ends_at}` changes when an event happens, as one value, and its date with it.
  - `ItemSetRepeat {item_id, repeat, repeat_from}`, on a task, where an empty rule stops it repeating.
  - `ItemSetTime {item_id, time}`, on a task, where an empty time clears it. A time is refused on a task without a date, and on events and notes.
  - `ItemSetParent {item_id, parent_id}`, where an empty parent puts the item back at the top of its space, at the end of the list it joins (`can-items-hold-other-items.md`).
  - `ItemSetPosition {item_id, position}` moves an item within its list, to a position between the items it goes between. The change made last wins, by the device's clock. A position that breaks the rules above is refused.
  - `ItemMove {item_id, space_id}`, to a space the member also sees, with everything under the item. Events, the item or any under it, can only move to a space with a Google calendar, and take the day they start in its time zone. It goes to the end of the new space's list. Its stickers on other pages stay. Members who can't see the new space receive the item as deleted. An occurrence of a repeating event, or an item with one under it, can't move to another space: its series moves in Google Calendar.
  - `ItemDelete {item_id}` leaves a tombstone, and the household removes the item's stickers on every page with it, so none is left pointing at nothing.
  - `ItemSetKind {item_id, kind, starts_on, ends_on, starts_at, ends_at}` turns a task into a note or an event, keeping its id, title, description, body page, the items under it and its completions, which aren't shown for a note or an event and are deleted with it. Only a task can be turned for now: the household refuses it on any other item, so when two devices turn the same task offline, the first to arrive wins and the other is refused. It changes the kind of every sticker of the item, and clears what the new kind can't keep:
    - **Into a note:** its date, time and repeat rule are cleared. The time fields are refused. The device takes its stickers off the calendar's pages in the same push, after the change; the household removes any calendar sticker left, as notes have no date.
    - **Into an event:** exactly one pair of time fields, as `ItemCreate` requires. Its repeat rule and time are cleared, so a repeating task becomes one event, and its date becomes the day it starts in its calendar's time zone, set by the household. Refused in a space whose `calendar_state` is `none` and on a task with items under it, so the device first moves the items under it up to its parent or the top of its space, and the task to a space with a Google calendar, in the same push. Its calendar stickers stay, moved to the event's day. The household then writes the event to the space's Google calendar, as for a new event.
    - Refused in an archived space, as every change there is.
- Devices receive the items they can see as `Item {id, kind, space_id, title, description, date, created_by, created_at, repeat, repeat_from, parent_id, starts_on, ends_on, starts_at, ends_at, time, series_id, position}`.

**Why:** Turning an item into another kind (#52) changes only its `kind`, so its id, stickers, children and body page stay. Per-field times let two people edit different fields of the same item offline without one undoing the other. Notes have no date for now; since every item has a `date` field, dating notes can come later with no migration.

**Rejected:**
- A table per kind, where turning one into another would copy it under a new id and move its stickers, children and pages.
- No limit on descriptions, where a very long one fails to save with an unclear reason.
