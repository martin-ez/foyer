# How is typed text stored and laid out?
Decided in #10, #30, #51, #334, #523, #764, #769, #770, #772, #812, #852, #910, #1032, #1036, #1038, #1040, #1041, #1042 and #1104

**Applies when:** storing, syncing, editing or drawing typed text on a page or in a space's list, or deciding what happens when two people edit the same text.

**Answer:**
- **Typed text is Notion-style blocks** (paragraphs, headings, lists) stored as Markdown, inside text groups. Each group has its own place and width on the page, and its blocks flow down from its top. A page can hold several groups, which people move, split and join. Text starts top-left with normal margins, like a document. There are no columns, databases or other complex layouts.
- **Where text belongs:** to its page, as ink does. Notes' pages hold it; Calendar pages take none, and the household refuses a group or block made on one (`what-is-a-page.md`). Everyone who sees a page sees and can change its text. Devices hold all the text they can see, as for items, not page by page as for ink. An item's text is deleted with it, and moves with it to another space.
- **Text groups,** in `text_groups`, sent as `foyer.text.v1.TextGroup`:
  - `id`: a UUID version 7 made by the device.
  - `page_id`: its page, which it never leaves.
  - `x`, `y`: its top-left corner in page points. `width`: in points, at most the page's, which its text wraps within. Height comes from laying out its text, identical everywhere, so it is not stored.
  - `placed_at`, `placed_by`: the time and member of the change that made or last moved it, for stacking (`what-is-a-page.md`).
  - `created_by`, `created_at`.
- **Text blocks,** in `text_blocks`, sent as `foyer.text.v1.TextBlock`:
  - `id`: a UUID version 7 made by the device. Locks and ink that follows text refer to it.
  - `group_id` and `order`, changed together as one value. `order` is up to 1,000 characters of 0-9, A-Z and a-z, never ending in 0, so another always fits between two and adding a block renumbers nothing. Blocks sort by `order` character by character, then by id.
  - `markdown`: the block as one line, at most 10,000 Unicode code points:
    - its type as Markdown's prefix: none for a paragraph, `# `, `## ` or `### ` for headings, `- ` for a bullet, `1. ` for a numbered item, after two spaces per level of nesting. Numbers are drawn, not stored, so adding one renumbers nothing;
    - inside, only `**bold**`, `*italic*` and `***both***`, each styled stretch marked on its own;
    - every other character Markdown would read as more is escaped with a backslash, so it reads as typed.
  - The household refuses Markdown it would not write that way, and line breaks: each paragraph is its own block.
  - `created_by`, `created_at`.
- **Changes:** `TextGroupCreate` (pushed with the group's first block, on a created page), `TextGroupMove` (brings it to the top), `TextGroupResize`, `TextGroupDelete` (with its blocks), `TextBlockCreate`, `TextBlockEdit`, `TextBlockDelete`, and `TextBlockMove` (within its group or to another on the page). Splitting a group is a new group and block moves; joining two is block moves and deleting the empty group, in one push. A group's place, its width, a block's group and order, and a block's text each keep the time and id of the change that last set them, and the change made last wins (`how-do-devices-stay-in-sync.md`).
- **Editing:**
  - A device sends a block's text after a one-second pause in typing, and when the person leaves the block, not on every key.
  - Text is read-only while the device is not up to date with the household.
  - **Locks:** the line someone is writing in, a block, a space's list line or a task's title typed in a list or a document, is theirs until they leave it, and nobody else can change it. Locks are per line, so two people can edit different blocks of one group, or different lines of one list.
    - They travel on the live lane (`how-do-people-see-who-else-is-on-a-page.md`) and are never stored. A device sends `Lock {line_id}` when the caret comes into a line, again at least every 5 seconds while its person types without `Typing`, and again on entering the page or list or connecting again; and `Unlock {line_id}` when they leave the line, after sending its text. Neither counts towards the day's live limit.
    - A lock ends 10 seconds after the holder's last `Lock`, `Typing` or saved edit of the line, or when they leave the page or list, lock another line or lose their connection, or the line leaves the list, so a device that goes away can't keep it. Another device of the same member takes it over.
    - The household sends `Locks {page_id | list_space_id, lines[]}`, each line with its member, to every device on the page or in the list whenever a lock starts or ends there, and to a device that enters where someone is writing. A device never hears of its own member's locks.
    - The household refuses another member's change to a held line: "Someone else is writing here." On a page, to a block's text, deleting it or its group, or moving it to another group; moving it within its group, and moving or widening its group, still work. In a list, to a line's text, turning it into a task, deleting it or moving it under an item; to a task's title, turning it into a line or deleting it, alone or with others, all or none; moving it within the list, ticking it, and its dates and stickers still work.
    - Others see the line washed in the writer's colour, with their chip at its start, and can't change it.
    - A task's details show the same on their title field, with what the writer types, wherever the device already hears that space's locks: opened over its list, or over a task's or an event's document in it. Anything typed there and not yet saved gives way. Opened from Today or the Calendar, the household's refusal is the answer. Nothing more is sent for them.
  - **Live text:** while someone else is on the same page or in the same list, the writer's device sends `Typing {line_id, text, caret}` as its person types or moves the caret, at most 4 a second, the latest last. `text` is the line's whole Markdown, or a task's title, at most 10,000 Unicode code points; `caret` counts the code points before the caret in the line as typed, without its prefix and escapes, with its stars.
    - The household passes it on as `Typed {member_id, line_id, text, caret}` to the other members' devices there, only from a member who holds the line or can take it, and never stores it. It takes or renews the line's lock, so a device that sends it sends no `Lock` meanwhile. Faster or longer ones are dropped.
    - Others see the words as typed and the writer's caret in their colour, until the saved text arrives. Saving is unchanged: the text is sent after a second's pause and when the writer leaves the line.
    - It counts towards the day's live limit; once that's reached, others see the saves only. Alone, a device sends none.
  - **Changes from elsewhere:** a change saved on another device, such as a task renamed in its details or by the same member's other device, shows at once in the line the caret is in, with the caret beside the words it was next to: the same distance from the line's end when the change came before it, the same from its start otherwise, and at the end of the new words when it was among those replaced. Only text typed there and not yet sent keeps the line as typed, and is sent as usual.
  - A group that grows past the page's bottom is cut off there and marked; people move, narrow or split it.
- **Drawing:**
  - Text keeps its size on the page, like paper, and people zoom to read it. It ignores the system's text size, which would break identical layout. A screen reader reads each group through an accessibility element over it.
  - Skia lays text out once, in page points, and only scales the drawing to zoom (#3).
  - Text sits on rows as far apart as a notebook page's guides, 18 points, on every page and on blank paper too. Each line takes whole rows, two for a first or second heading and one for anything else, with its baseline on the guide at their foot, and blocks have no space of their own between them. On a page printed with a notebook's guides, new text starts at the left margin and runs to the right one, and a group moved or narrowed lands on the guides' rows and columns, never past the margin. The rows decide layout only: nothing stored changed when they came in, so text already typed moved onto them and ink beside it stayed where it was.
  - Text is drawn in IBM Plex Sans and emoji in Noto Color Emoji, both bundled with the apps (emoji loaded only when a page has some) and under the SIL Open Font License, so emoji lay out the same everywhere. Which fonts is a design choice.

**In the new app** (`how-is-foyer-being-rebuilt-around-documents.md`), as `foyer.documents.v1.Line`:
- **Text is lines in an item's document,** with no groups or pages. A line has a kind beside its text: text, a heading, a small heading, a bullet, a number or a picture. A picture's caption is its line's text.
- **A line has no level,** and headings have two sizes. Converting today's text puts a list item that was inside another beside it, in the same order, and makes second and third headings small ones. The conversion's report names every document with such list items.
- **The text** holds only `**bold**`, `*italic*`, `***both***` and marks, written `[words](mark)`, with everything else escaped, and is still at most 10,000 characters. A mark is a web or mail address, or `item:` and an item's id, whose words are left empty, since the app shows that item's title.
- **A link is never a card,** on a line of its own or in a sentence: it's the item's name, underlined in its space's colour, and grey words for an item that was deleted or that its reader can't see: the same words for both, since the household doesn't tell a device which it is. Ticking a linked task ticks the task itself, and deleting a link leaves the item. Opening one isn't going a level deeper: Back returns to the document with the link.
- **An app keeps a kind of line or a mark it doesn't know,** and shows its words, so an app that hasn't been updated yet never loses what a newer one wrote.
- **The rules that turn an action into changes** are in `@foyer/shared/documents`, not in the app's screens, such as where a new line goes, what it copies from the line before, and what becomes the title when a line turns into an item. Agents will use the same ones.
- **Text becomes an item** when it's made a task, given a date, or opened and written in. It turns back into text once its person leaves it, if nothing makes it one any more: it isn't a task, has no date or icon, was never ticked, holds nothing, and nothing links to it.
- **A new line copies the one before it,** a task after a task, and goes under it, so what's typed among a task's own tasks stays there.
- **One person writes in a line at a time.** The line, or the item's title, is held by the device its person types in, not by the member, so the same member elsewhere can't replace words being typed. Ticking, moving and opening it stay open to everyone.
  - It's held from when the caret comes in until they leave it, or until a minute without typing.
  - A dropped connection lets go of it. What was typed then is sent once it's back, and kept beside what someone wrote meanwhile, as `how-do-devices-stay-in-sync.md` says.
  - Deleting it, or turning it into an item, waits until it's free. Nobody is refused.
- **Words are saved** after a second's pause, at least every 10 seconds of typing without one, on leaving the line, and when the app goes out of sight.

**Why:**
- Markdown keeps text simple and portable, and blocks make switching a line's type easy.
- Groups placed on the page keep text as tangible as everything else, and let ink over a block stay with it.
- Text must lay out identically everywhere, so ink stays aligned with it.
- Text on the paper's own rows lines up with the guides and with ink written beside it, as on paper. Households held little typed text when the rows came in, so moving it once cost less than storing each block's spacing.
- Orders that fit between each other let two offline devices add blocks without renumbering.
- Escaping keeps text as typed, and one way of writing each block lets the household check it.
- Text is small, so holding all of it lets notes and search work without opening each page.
- Every message counts against the free plan's daily requests, so typing is sent on a pause.
- Merging simultaneous edits to the same text is the hard part of collaborative editing; for a household, locks avoid it at almost no cost.
- Locks don't cover a rename made outside the line, a lock that ended after 10 seconds without typing, or the same member's other device. A line that kept showing what it held before would send it back with the next edit, silently undoing the other change.
- A rename started in a task's details while someone writes its title is refused once sent. Where the device already hears the list's locks, saying so before costs nothing more.
- Seeing the words as they're typed makes two people writing one list or page feel like paper they both write on. The whole line each time puts right anything a lost message missed, and the lock means nobody else's change needs merging into it.
- Ten seconds without typing frees a line someone walked away from soon after, and saying so again every 5 seconds keeps it through typing without a pause, which sends no text, for one request at most every 5 seconds.
- In the new app a line is held for a minute, not 10 seconds: its hold is renewed by what's typed and saved, never by messages of its own, and people stop to think. Changing words that someone moved or deleted no longer refuses them, so a longer hold costs others only a wait.
- Keeping the levels of today's lists would add a field to every line in the new app, which the document would also have to show and edit.

**Rejected:**
- A flowing, scrolling document with ink on top: ink drifts from the text it refers to.
- Notion's columns and databases: complexity Foyer does not need.
- Integer block numbers: inserting renumbers the rest, and offline inserts clash.
- Sending text on every key.
- Following the system's text size.
- Keeping the spacing text was typed with, block by block, when the rows came in: it would have to be stored for every block.
- The system's emoji fonts, which differ between the iPad and the web and change line breaks (#3).
- Merging concurrent edits (operational transformation or a text CRDT): complex.
- The edit made last wins on a whole block, for good: it silently loses someone's text.
- A lock lasting 30 seconds without typing, or until its holder leaves the line: a line left with the caret in it stays locked (#51).
- A task's title typed in a list saved on a pause without a lock or live text (#769): two people could rename the same task at once, one silently losing.
- Locks also heard on the week showing a day's page (#51): nobody types on Calendar pages since #770, so no one on a week edits a day's text.
- A task's details opened from Today or the Calendar joining its space's list while they're open, to hear its locks (#852): others in the list would see that member there, in a list they never opened.
