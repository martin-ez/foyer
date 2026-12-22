# What does the Notebook show?
Decided in #29, #329, #335, #362, #588 and #590

**Holds only for today's app.** It's replaced in the new one, where a note is a document like any other and there are no notebooks (`how-is-foyer-being-rebuilt-around-documents.md`).

**Applies when:** building a space's or the Inbox's notebook, listing notes anywhere, or deciding where a new note goes and which page a notebook opens on.

**Answer:**
- **Each space has a notebook, and so does the Inbox,** for quick notes with no space yet: a journal of the space's note pages, turned page by page. There is no notebook of every space's notes.
- **Contents:** the space's notes, those under other items included, in the order they were made (`created_at`, then id), each with its pages in order (`what-is-a-page.md`). An archived space's notebook is only looked at.
- **Where it opens:** on the page anyone last changed today, by the device's own day: of its pages, the one whose `changed_at` is latest that day. If nobody changed one today, on a fresh page at its end, headed with the space and today's date.
- **That is worked out only when the notebook opens.** An open notebook stays on its page, whatever anyone changes meanwhile.
- **A fresh page** is a new note not made until something is put on it: its `ItemCreate`, its first page's `PageCreate` and the first stroke, text or sticker go in one action, so leaving it empty makes nothing. Its note is untitled, so it's named by the day it was made (`what-is-an-item.md`). New note opens the same fresh page, at the notebook's end.
- **A captured note** opens alone on its own first page, as a whole page, and is laid into its notebook when it's done (`how-does-capture-work.md`). Given words in the capture, it's made at once with them as its title, since the title is what someone meant to keep, even if its page stays empty. Opened untitled, it's made only once something is put on it, as the notebook's fresh page is, and isn't kept when nothing is.
- **Turning:** pages turn one by one in order. After the last note's last page, a writable notebook always has its fresh page, counted among its pages, then its back cover. An archived space's notebook ends at its last page.
- **Two people writing offline on the same day** make two notes, not one note with a page each.
- **Filing a note** from the Inbox moves it to another space's notebook, as moving any item does.

**Why:**
- Notes should feel like a journal, written one after another, not a list of documents to search.
- A notebook per space keeps a project's or a person's notes together, and the Inbox's catches what has no space yet.
- Opening where the day's writing is takes people back to what they were doing, and a fresh page on a new day is where a paper notebook would be open.
- Making a note only once something is on it keeps notebooks free of empty notes.
- A note a day, rather than a page a day in the newest note, keeps each untitled note's name saying which day it is from.

**Rejected:**
- One Notebook of every space's notes, with new notes in the last space picked there (#335): the design gives each space and the Inbox its own.
- Opening on the newest note: it is not where today's writing is when someone wrote in an older note today.
- A page a day added to the newest note: two people writing offline would add two pages, and the note's name would no longer say which day each page is from.
- The newest stroke's time to know what changed today: it misses typed text and stickers.
