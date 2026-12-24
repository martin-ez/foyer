# How is Foyer being rebuilt around documents?
Decided in #1032, #1033, #1034, #1050, #1051, #1100, #1145 and #1221

**Applies when:** building anything in Foyer, changing today's app, finding a bug in it, using code of one app in the other, or reading another record while both apps are here.

**Answer:**
- **Everything is a document.** Foyer stores one kind of thing, an item, and whatever is in it is its document: lines of text and other items, in one order. A task, a note, an event and a space are the same item with different things set on it. The [data model](https://claude.ai/artifact/6FZYDeDHqdwRp48awwdgR9) says what's stored and who sees it, and the [boards](https://claude.ai/artifact/S7NPiDMmStoxUHGrmK6cEu) how it looks and what people can do. The owner approved both.
- **What goes:** pages, stickers, the notebook, the pen's tools and the cards, and one Google calendar for each space, in favour of one Foyer calendar in each person's own Google account.
- **Ink already written is kept,** stored and not shown, in a form that lets it come back.
- **A new app and a new store, beside today's.** The new app opens at its own address, `/new`, with today's sign-in, and nothing in today's app links to it. Everything the household has is converted into the new store, and the household switches to it once (#1052). Then today's app and its store are removed (#1053 and #1054).
- **The switch is one the owner makes, on one day,** with the steps in `docs/switching.md`:
  - Today's store is frozen first: it can be read and not changed, and says so. Then it's converted, and the household can switch only when every check passed and nothing changed since.
  - The backend keeps which app opens at Foyer's usual address, and says so in `foyer.status.v1.StatusService.GetStatus`, to anyone. Each browser keeps the last answer, opens that app at once, asks again in the background, and changes over by itself when the answer is another. After the switch, `/new/…` leads to the usual address.
  - What a device changed in today's app and never sent isn't dropped or added by itself: the new app lists it in words, from a row at the top of Today, until the member ticks it off.
  - Today's store is kept, frozen, for two weeks, and the household can go back to it until then. What was written since isn't copied back: each member gets a list of what they can see of it. Whoever signed in since signs in once more.
  - Google Calendar is turned on last, as `how-does-the-new-app-keep-google-calendar-in-step.md` says.
- **No hybrid:** the two never share a screen, a store or a switch inside the app. They share only parts that work the same in both, listed in `scripts/check-apps-apart.mjs`, such as signing in and working out repeats. Only the conversion and the switch use both.
- **Today's app gets no fixes until the switch,** even for something lost, refused or broken, unless the owner asks for one. Its bugs aren't filed, unless they also affect the new app, the conversion or the switch, and an issue that's only about today's app is closed. What it stores doesn't change, so the conversion always knows what it reads.
- **The iPad keeps an app of its own,** which moves to the new app at the switch:
  - **Its screens are native,** and the same ones the web app shows, from the same code. Only what draws, moves, measures, or takes touches and typing has a version of its own for the iPad.
  - **It's installed over today's app,** in the trial week before the switch too, never beside it. During that week, today's Foyer is used in the iPad's browser. Going back means installing today's last build again. Until the switch, `main` goes on building today's iPad app, which the Mac installs every few days.
  - **The Mac installs the app the household uses,** which it asks the backend, so the switch and going back each reach the iPad with its next install. Until then, the iPad opens the app it has. After going back, the new app there goes on opening and being usable, and says nothing about it: the owner installs today's at once.
  - Not built yet: typing, #1218, and holding, dragging and photos to add and zoom, #1219.
- **The other records** say how today's app works. In the new app:
  - These no longer hold, and say so at their top: `what-is-a-page.md`, `what-is-a-sticker.md`, `what-does-a-stickers-position-mean.md`, `what-does-the-notebook-show.md`, `how-is-a-notebook-page-written-on.md`, `which-tools-does-a-pen-offer-and-when-do-they-show.md`, `how-do-people-move-around-foyer.md` and `where-do-calendar-events-live.md`.
  - The others hold, except where the data model or the boards say otherwise, as they do of the kinds of item, a private space that can be shared later, notes that hold lines, and a web app that keeps the household on the device. The issue that builds such a part brings its record up to date.

**Why:**
- Tasks, notes, events and spaces each had rules of their own for what they hold, and a task that became a note or an event couldn't turn back. As one kind of thing, any of them can hold text, be ticked, have a date and turn back.
- Phones come first now, and a document fits any screen, while a page of paper has one size.
- Today's app never depends on the new one. It stays the household's real one until the switch, and is there to go back to after it. If the work stalls, the new app can be deleted as a set of folders.
- Typing and scrolling on the iPad stay iPadOS's own, while as few screens as possible are written twice.
- A bug that's only in today's app goes away with it at the switch, so a fix would soon be thrown away.

**Rejected:**
- **Changing today's app and its store in place,** a step at a time: each step would also have to keep today's paper views working, and those are being removed.
- **Fixing what's lost, refused or broken in today's app,** which was the rule until #1145: agents went on filing issues that the owner then closed, because they go away with that app.
- **Copying what was written since the switch back into today's store:** it would need a second conversion, the other way, for a case that should never come. The owner chose a list.
- **A button to add an unsent change again:** each kind of change would need one, for a list that's short and seen once. The owner chose words.
- **Each device sending its old changes into the new store by itself:** they were made against today's store as it was, and may say again what someone has changed since.
- **Deciding which app opens by a deploy:** a deploy takes minutes and reaches a browser one open later, and going back would need another.
- **The web app's screens in a web view inside the iPad app:** typing and scrolling would be Safari's.
- **Using the web app on the iPad for the trial week,** and building the iPad app after it.
- **The new iPad app beside today's** during the trial, as a second app.
- **A switch inside the app** between today's views and the new ones: the two would grow into one that's neither, and today's app would depend on the new one.
