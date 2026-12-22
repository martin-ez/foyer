# How is Foyer being rebuilt around documents?
Decided in #1032, #1033 and #1034

**Applies when:** building anything in Foyer, changing today's app, using code of one app in the other, or reading another record while both apps are here.

**Answer:**
- **Everything is a document.** Foyer stores one kind of thing, an item, and whatever is in it is its document: lines of text and other items, in one order. A task, a note, an event and a space are the same item with different things set on it. The [data model](https://claude.ai/artifact/6FZYDeDHqdwRp48awwdgR9) says what's stored and who sees it, and the [boards](https://claude.ai/artifact/S7NPiDMmStoxUHGrmK6cEu) how it looks and what people can do. The owner approved both.
- **What goes:** pages, stickers, the notebook, the pen's tools and the cards, and one Google calendar for each space, in favour of one Foyer calendar in each person's own Google account.
- **Ink already written is kept,** stored and not shown, in a form that lets it come back.
- **A new app and a new store, beside today's.** The new app opens at its own address, `/new`, with today's sign-in, and nothing in today's app links to it. Everything the household has is converted into the new store, and the household switches to it once (#1052). Then today's app and its store are removed (#1053 and #1054).
- **No hybrid:** the two never share a screen, a store or a switch inside the app. They share only parts that work the same in both, listed in `scripts/check-apps-apart.mjs`, such as signing in and working out repeats. Only the conversion reads both stores.
- **Today's app only gets fixes,** for something lost, refused or broken. What it stores doesn't change, so the conversion always knows what it reads.
- **The iPad keeps an app of its own,** which moves to the new app at the switch (#1050).
- **The other records** say how today's app works. In the new app:
  - These no longer hold, and say so at their top: `what-is-a-page.md`, `what-is-a-sticker.md`, `what-does-a-stickers-position-mean.md`, `what-does-the-notebook-show.md`, `how-is-a-notebook-page-written-on.md`, `which-tools-does-a-pen-offer-and-when-do-they-show.md`, `how-do-people-move-around-foyer.md` and `where-do-calendar-events-live.md`.
  - The others hold, except where the data model or the boards say otherwise, as they do of the kinds of item, a private space that can be shared later, notes that hold lines, and a web app that keeps the household on the device. The issue that builds such a part brings its record up to date.

**Why:**
- Tasks, notes, events and spaces each had rules of their own for what they hold, and a task that became a note or an event couldn't turn back. As one kind of thing, any of them can hold text, be ticked, have a date and turn back.
- Phones come first now, and a document fits any screen, while a page of paper has one size.
- Today's app never depends on the new one. It stays the household's real one until the switch, and is there to go back to after it. If the work stalls, the new app can be deleted as a set of folders.

**Rejected:**
- **Changing today's app and its store in place,** a step at a time: each step would also have to keep today's paper views working, and those are being removed.
- **A switch inside the app** between today's views and the new ones: the two would grow into one that's neither, and today's app would depend on the new one.
