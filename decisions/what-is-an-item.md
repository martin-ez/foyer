# What is an item?
Decided in #21, #26, #28, #29, #52, #59, #60, #80, #129, #334, #335, #590, #753, #772, #876, #1032, #1036 and #1037

**Applies when:** storing, syncing or changing tasks, events, notes or budget items, adding a field or a kind of item, or turning an item into another kind.

**Answer:**
- **An item is a task, an event, a note or a budget item,** in the household's one `items` table with its `kind`. Fields one kind does not use are empty. Each item lives in one space, which decides who sees and changes it (`what-is-a-space-and-who-can-see-it.md`), and can have stickers on several pages (`what-is-a-sticker.md`).
- **Fields of every kind:**
  - `id`: a UUID version 7 made by the creating device (`what-does-an-id-look-like.md`), which no item or list line has had, but for a line turned into a task.
  - `kind`: `task`, `event`, `note` or `budget`.
  - `space_id`.
  - `title`: trimmed, at most 500 Unicode code points, and never blank but on a note, which is untitled when it's empty (below).
  - `description`: plain text, at most 10,000 Unicode code points, on events only: it's the field Google Calendar sees, shown as the opening paragraph of the event's document. A task has none: its writing is its document (`can-items-hold-other-items.md`), and capture's details line writes the document's first line. The household refuses a title or description that breaks these rules.
  - `date`: an optional ISO 8601 date (`how-are-dates-and-times-stored.md`). Only the household sets an event's. Notes have none: it is refused on a note in `ItemCreate` and `ItemSetDate`.
  - `created_by`, `created_at`. An event added in Google Calendar has no `created_by`, and Google's time as `created_at`.
  - `parent_id`: the item it is under, of any kind, or empty (`can-items-hold-other-items.md`).
  - `position`: its place in its list, among items and list lines in the same space under the same parent (`how-do-tasks-work.md`, `what-does-a-spaces-list-hold.md`). It uses 0-9, A-Z and a-z, never ends in 0, has at most 1,000 characters, and sorts as text, as a fractional index: `VV` goes between `V` and `W`, so moving an item changes only its own position. Equal positions sort by id. The household puts a new item, or one moved to another space or parent, after every other item and line in its list. It keeps `position_at` and `position_change_id`.
- **Task fields:**
  - `repeat` and `repeat_from`: the repeat rule and where its next date comes from, empty for a task that does not repeat (`how-do-tasks-work.md`).
  - `time`: an optional ISO 8601 local time of hours and minutes, with no duration, such as `19:00`. Only a dated task has one, and clearing the date clears it. It keeps `time_at` and `time_change_id`; clearing the date counts as setting it, so an earlier time sent afterwards has no effect.
- **Event fields:**
  - When it happens, with exactly one pair set: `starts_on` and `ends_on` (dates, `ends_on` its last day) for an all-day event, or `starts_at` and `ends_at` (instants) for an event with times. It never ends before it starts. The four change as one value, with one `time_at` and `time_change_id`.
  - `series_id`: the Google Calendar series it is an occurrence of, a UUID version 7 the household makes for each series, empty otherwise, and set only by the household (`where-do-calendar-events-live.md`). The app uses it to say an event repeats and that its series is changed in Google Calendar.
- **Budget item fields:** `budget_kind`, `amount` and `paid_by_hand`, each with its own `_at` and `_change_id`, and `repeat`, `repeat_from` and `date` as a task has them, within the rules in `how-does-the-budget-work.md`. A budget item lives only in the Budget space, which holds no other kind.
- **An untitled note** reaches devices with its title empty. Wherever it's named, such as its sticker, its page's head, lists, the notebook and screen readers, it shows "Note, " and the day it was made, from its `created_at` in the device's time zone and language, such as "Note, 10 December 2026". That name is never stored, and a title typed later replaces it. Notes already titled with their day keep that title. Only tasks turn into other kinds, so an untitled note never needs a title to change kind.
- **Conflicts:** each field keeps the time and id of the change that last set it, and the change made last wins field by field (`how-do-devices-stay-in-sync.md`).
- **Changes,** by any member who sees the item's space:
  - `ItemCreate {item_id, kind, space_id, title, description, date, starts_on, ends_on, starts_at, ends_at, budget_kind, amount, paid_by_hand, repeat}`, in a space the member sees, at the end of its list. Time fields are required for an event and refused for other kinds, and an event's date must be empty. Events need a space with a Google calendar (`calendar_state` not `none`), so never an Inbox. `budget_kind`, `amount`, `paid_by_hand` and `repeat` are for budget items only (`how-does-the-budget-work.md`).
  - A note is `ItemCreate {kind: note, space_id, title}`, in the space whose notebook it is made in, the Inbox's included, sent only when something is first put on a fresh page (`what-does-the-notebook-show.md`). Its title may be empty, which makes it untitled, as a fresh page's note is. A note appears on a page only as a sticker on its parent note's first page; under a task or an event, it shows in their document.
  - `ItemSetTitle {item_id, title}`: an empty title is refused but on a note, which it makes untitled again. `ItemSetDescription {item_id, description}`.
  - `ItemSetDate {item_id, date}`: empty clears it, except on a repeating task. Refused on events.
  - `EventSetTime {item_id, starts_on, ends_on, starts_at, ends_at}`: when an event happens, as one value, and its date with it.
  - `ItemSetRepeat {item_id, repeat, repeat_from}`, on tasks and budget items; an empty rule stops a task repeating.
  - `ItemSetAmount`, `ItemSetBudgetKind` and `ItemSetPaidByHand`, on budget items only (`how-does-the-budget-work.md`).
  - `ItemSetTime {item_id, time}`, on dated tasks only; empty clears it.
  - `ItemSetParent {item_id, parent_id}` (`can-items-hold-other-items.md`).
  - `ItemSetPosition {item_id, position}`: a position between the items it goes between. A position that breaks the rules above is refused.
  - `ItemMove {item_id, space_id}`: to another space the member sees, with everything under it, at the end of the new list. Its stickers on other pages stay, and members who cannot see the new space receive it as deleted. Events in the move need a space with a Google calendar, and take the day they start in its time zone. An occurrence of a repeating event, or an item holding one, cannot move: its series moves in Google Calendar. Nothing moves into or out of the Budget space.
  - `ItemDelete {item_id}`: leaves a tombstone, and the household removes the item's stickers from every page and deletes the list lines under it.
  - `ItemSetKind {item_id, kind, starts_on, ends_on, starts_at, ends_at}`: turns a task into a note or an event. No item turns into or from a budget item.
- **Turning a task into a line of its list,** and a line into a task, is in `what-does-a-spaces-list-hold.md`.
- **Turning a task into a note or an event,** from its editor, after the app says what will change:
  - It keeps its id, title, children, stickers on notes' and calendar pages, and completions, which are hidden and deleted with it. Its stickers take the new kind.
  - Only tasks turn: the household refuses turning any other item. When two devices turn a task offline, the first to arrive wins and the other is refused.
  - **Into a note:** its date, time and repeat rule are cleared, and time fields are refused. The device takes its calendar stickers off in the same push, after the change, and the household removes any left. Its children stay, and it opens in its notebook. A note holds no lines, so the household refuses the turn while lines are under the task: in the same push, the device first deletes them, and after the turn writes them as one text group at the top of the note's first page, below what's on it, one block per line, then places a sticker there below that text for each child that has none. The device measures the text, so the stickers never land on it.
  - **Into an event:** the app asks when, starting from the task: at its time for an hour, all day on its date, or all day today if undated. It needs exactly one pair of time fields. Its repeat rule and time are cleared, so a repeating task becomes one event on its next date, and the household sets its date in its calendar's time zone. It is refused in a space with `calendar_state` `none`, so in the same push the device first moves the task, with everything under it, to a space with a Google calendar, which the app asks for. Its children and lines stay under it, out of Google. Its calendar stickers move to the event's days, and the household writes it to Google as a new event.
- Devices receive items as `Item {id, kind, space_id, title, description, date, created_by, created_at, repeat, repeat_from, parent_id, starts_on, ends_on, starts_at, ends_at, time, series_id, position, budget_kind, amount, paid_by_hand}`.

**In the new app** (`how-is-foyer-being-rebuilt-around-documents.md`), as `foyer.documents.v1.Item`:
- **There's one kind of item.** Whether it's a task, when it is, how it repeats and its icon are values set on it, so nothing turns into another kind. A budget item is an item in the Budget with a kind and an amount (`how-does-the-budget-work.md`), and a space is an item without a parent (`what-is-a-space-and-who-can-see-it.md`).
- **A title can be empty** on any item, and is still at most 500 characters. No item has a description: its words are the lines in it (`how-is-typed-text-stored.md`).
- **When** is one value: a start, and an end or none, each a day or a day and a time (`how-are-dates-and-times-stored.md`). An item with a date can have no `position`: it belongs to its document without being a row of it, as something added on the calendar does.
- **A tick** is a row of its own, for one occurrence of a repeating task. The household works out a repeating task's next date from the day it's ticked on, which the device sends, and unticking brings the date back unless someone changed it since.
- **Something that repeats is one item.** A date moved or skipped on its own is a row, `Occurrence {item_id, occurrence, when, skipped}`, named by the day the rule falls on. The change made to it last wins, and it reaches whoever sees the item. `OccurrenceSet` with neither `when` nor `skipped` puts the date back.
- **One date made an item of its own** keeps the item it's from in `series_id` and its day in `occurrence`. The household skips that day in the series, refuses a second item for it, and doesn't let it repeat. It outlives the series.
- **Turning an item back into text:** once a person leaves an item with nothing in it, their device asks, and the household decides, since only it knows of links from spaces they can't see. It does nothing, without saying so, for a task, a space or a budget item, and for one with a date, an icon, past ticks, stored ink, anything in it, or a link to it. An item without a title is deleted.
- **A line and an item share their ids.** A change to an item that has turned back into text makes it the item again, as does putting something in it or linking to it, so nothing a person did is lost to a turn they hadn't seen.

**Why:**
- Turning an item changes only `kind`, so its id, stickers and children stay (#52).
- A time for each field lets two people edit different fields offline without undoing each other.
- Every item has a `date`, so dated notes can come later with no migration.
- A note is often started body first, with nothing to call it yet. Leaving its title empty names it by its day without asking for a title, follows each device's time zone and language, and brings the day back when its title is cleared.

**Rejected:**
- A table for each kind: turning an item would copy it under a new id and move its stickers, children and pages. Budget items share the table too, so they tick, repeat and hold lines as tasks do.
- Descriptions without a limit: a very long one fails to save with an unclear reason.
- A task's description beside its document (#772): the same words would have two places.
- Moving a task's children up when it becomes an event, as before #772: events hold items.
- Titling a new note with the day its fresh page was started, as notes were before #590: a stored day can't be told from a title someone wrote, so it can't follow the device's language, or come back when a title is cleared.
- Naming an untitled note after its first line of typed text, and only a note of ink by its day: the owner chose one name for every untitled note.
- Asking for a note's title when it's put away: one more step every time.
