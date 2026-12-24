# How is typed text stored?
Decided in #10, #30, #51, #764, #769, #772, #1032, #1036, #1038, #1040, #1041, #1042, #1104 and #1053

**Applies when:** storing, syncing, editing or drawing typed text, or deciding what happens when two people edit the same text.

**Answer:**
- **Text is lines in an item's document,** as `foyer.documents.v1.Line`. A line has a kind beside its text: text, a heading, a small heading, a bullet, a number or a picture. A picture's caption is its line's text.
- **A line has no level,** headings have two sizes, and numbers are drawn, not stored, so adding one renumbers nothing.
- **Lines and items share one order** (`can-items-hold-other-items.md`), by `position`, which `what-is-an-item.md` describes.
- **The text** holds only `**bold**`, `*italic*`, `***both***` and marks, written `[words](mark)`, with everything else escaped, and is at most 10,000 Unicode code points on one line. The household refuses text it would not write that way. A mark is a web or mail address, or `item:` and an item's id, whose words are left empty, since the app shows that item's title.
- **A link is never a card,** on a line of its own or in a sentence: it's the item's name, underlined in its space's colour, and grey words for an item that was deleted or that its reader can't see: the same words for both, since the household doesn't tell a device which it is. Ticking a linked task ticks the task itself, and deleting a link leaves the item. Opening one isn't going a level deeper: Back returns to the document with the link.
- **An app keeps a kind of line or a mark it doesn't know,** and shows its words, so an app that hasn't been updated yet never loses what a newer one wrote.
- **The rules that turn an action into changes** are in `@foyer/shared/documents`, not in the app's screens, such as where a new line goes, what it copies from the line before, and what becomes the title when a line turns into an item. Agents will use the same ones.
- **Text becomes an item** when it's made a task, given a date, or opened and written in. It turns back into text once its person leaves it, if nothing makes it one any more, as `what-is-an-item.md` says.
- **A new line copies the one before it,** a task after a task, and goes under it, so what's typed among a task's own tasks stays there.
- **One person writes in a line at a time.** The line, or the item's title, is held by the device its person types in, not by the member, so the same member elsewhere can't replace words being typed. Ticking, moving and opening it stay open to everyone.
  - It's held from when the caret comes in until they leave it, or until a minute without typing.
  - A dropped connection lets go of it. What was typed then is sent once it's back, and kept beside what someone wrote meanwhile, as `how-do-devices-stay-in-sync.md` says.
  - Deleting it, or turning it into an item, waits until it's free. Nobody is refused.
  - What others see of it as it's typed is in `how-do-people-see-who-else-is-on-a-page.md`.
- **Words are saved** after a second's pause, at least every 10 seconds of typing without one, on leaving the line, and when the app goes out of sight.

**Why:**
- Marks written as Markdown keep text simple and portable, and a kind for each line makes switching it easy.
- Escaping keeps text as typed, and one way of writing each line lets the household check it.
- Every message counts against the free plan's daily requests, so typing is saved on a pause.
- Merging simultaneous edits to the same text is the hard part of collaborative editing; for a household, holding a line avoids it at almost no cost.
- A hold is renewed by what's typed and saved, never by messages of its own, and people stop to think, so it lasts a minute. Changing words that someone moved or deleted no longer refuses them, so a longer hold costs others only a wait.
- Levels would add a field to every line, which the document would also have to show and edit.

**Rejected:**
- Notion's columns and databases: complexity Foyer does not need.
- Integer line numbers: inserting renumbers the rest, and offline inserts clash.
- Sending text on every key.
- Merging concurrent edits (operational transformation or a text CRDT): complex.
- The edit made last wins on a whole line, for good: it silently loses someone's text.
- A hold lasting until its person leaves the line, however long: a line left with the caret in it stays locked (#51).
- A title saved on a pause without being held (#769): two people could rename the same task at once, one silently losing.
