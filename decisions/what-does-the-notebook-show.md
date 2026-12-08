# What does the Notebook show?
Decided in #29, #335, #362 and #329

**Applies when:** building a space's or the Inbox's notebook, listing notes anywhere, or deciding where a new note goes and which page a notebook opens on.

**Answer:** Each space has a notebook, and so does the Inbox, for quick notes that have no space yet: a journal of the space's note pages, flipped through page by page. There's no notebook of every space's notes.

- **What's in it:** the space's notes, notes under other items included, in the order they were made (`created_at`, then id), and each note's pages in order: its first page, then the pages added to it (`what-is-a-page.md`). An archived space's notebook is only looked at.
- **Where it opens:** on the page anyone last changed today, by the device's own day, as Today uses the device's date: among the notebook's pages, the one whose `changed_at` is latest within that day (`what-is-a-page.md`). When nobody has changed one today, it opens on a fresh page at its end, headed with the space and today's date. A change by anyone counts.
- **When that's worked out:** only when the notebook is opened. A notebook that's already open stays on its page, whatever anyone changes meanwhile (`when-does-what-people-see-change.md`).
- **A fresh page** is a new note that isn't made until something is put on it: its `ItemCreate`, its first page's `PageCreate`, and the first stroke, text or sticker go in one action. Leaving it empty makes nothing. It's titled with the day, as any new note is (`what-is-an-item.md`). New note opens the same fresh page, at the notebook's end.
- **A captured note** (`how-do-tasks-work.md`) is made at once, titled with what was captured, since the title is what someone meant to keep, and its notebook opens on its first page, before the fresh page.
- **Turning:** the pages turn one by one in that order, and after the last note's last page, a writable notebook always has its fresh page, counted among its pages, then its back cover. An archived space's notebook ends at its last page.
- **Two people writing offline on the same day** make two notes, rather than one note with a page for each day.
- **Filing a note** from the Inbox moves it to another space's notebook, as moving any item does.

**Why:** Notes should feel like a journal, written one after another, rather than a list of documents to search. A notebook per space keeps a project's or a person's notes together, and the Inbox's catches what has no space yet. Opening where the day's writing is takes people back to what they were doing, and a fresh page on a new day is where a paper notebook would be open. Making a note only once something is on its page keeps notebooks free of empty notes. A note a day, rather than a page a day added to the newest note, keeps each note's title saying which day it's from.

**Rejected:**
- A sticker for each note on its space's page, as tasks had then: space pages were the tasks' lists.
- A whole Notebook of every space's notes, with new notes going in the last space picked there, kept on each device: the design gives each space and the Inbox a notebook of its own (#335).
- Opening on the newest note: it isn't where the day's writing is when an older note was written in today.
- A page a day added to the newest note: two people writing offline the same day would add two pages, and the note's title would no longer say which day each page is from.
- The time of a page's newest stroke to know what changed today, which misses typed text and stickers.
