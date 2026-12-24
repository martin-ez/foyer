# How is Foyer being rebuilt around documents?
Decided in #1032, #1033, #1034, #1050, #1051, #1100, #1145, #1221, #1052, #1053, #1246 and #1249

**Applies when:** building anything in Foyer, or meeting something of the paper app, which Foyer was until December 2026: its store or its contracts.

**Answer:**
- **Everything is a document.** Foyer stores one kind of thing, an item, and whatever is in it is its document: lines of text and other items, in one order. A task, a note, an event and a space are the same item with different things set on it. The [data model](https://claude.ai/artifact/6FZYDeDHqdwRp48awwdgR9) says what's stored and who sees it, and the [boards](https://claude.ai/artifact/S7NPiDMmStoxUHGrmK6cEu) how it looks and what people can do. The owner approved both.
- **What went:** pages of paper, stickers, the notebook, the pen's tools and the cards, and one Google calendar for each space, in favour of one Foyer calendar in each person's own Google account.
- **The paper app's ink is erased.** The new store kept every drawing at first, without showing any, and then dropped them for good, with their format and every note that had nothing else in it. The code that drew ink and heard the Pencil was removed with the paper app. The last version that has it whole is 25fe278, for whoever brings ink back (#1250).
- **The household switched on 24 December 2026,** once, from the paper app and its store to a new app and a new store built beside them. Everything it had was converted, with every check passed on its own data.
- **The paper app was removed right after** (#1053), without waiting the two weeks in which the household could have gone back to it, because the owner decided it isn't going back. Nobody can now: its store stays frozen until it's removed too (#1054), and nothing opens it.
- **Foyer opens at its usual address.** While it was built it was at `/new`, so addresses there, and the paper app's own, lead to the page they name. The calendar's address, where the paper app started, opens Foyer as its usual address does, unless Foyer itself went there. Its backend's addresses stay under `/new`.
- **Every household starts in the new store,** from its first sign-in, and the switch, the conversion and the way back are gone. Until the paper app's store is removed, it only copies itself every week, and says which calendars that app made in Google, so that they don't show among someone's other calendars.
- **The iPad keeps an app of its own.** Its screens are native, and the same ones the web app shows, from the same code. Only what draws, moves, measures, or takes touches and typing has a version of its own for the iPad.

**Why:**
- Tasks, notes, events and spaces each had rules of their own for what they hold, and a task that became a note or an event couldn't turn back. As one kind of thing, any of them can hold text, be ticked, have a date and turn back.
- Phones come first now, and a document fits any screen, while a page of paper has one size.
- Keeping an app that nobody goes back to means checking two of everything, and an old browser or iPad that could still open it.
- No drawing was worth saving, and ink that returns starts afresh, so nothing needs the old ones or their format.
- Typing and scrolling on the iPad stay iPadOS's own, while as few screens as possible are written twice.

**Rejected:**
- **Changing the paper app and its store in place,** a step at a time: each step would also have to keep the paper views working, and those were being removed.
- **Keeping the paper app until 7 January 2027,** two weeks after the switch, as first decided: it was only there to go back to.
- **Keeping the paper app's ink, stored and not shown,** as first decided, so that it could come back: it won't.
- **The web app's screens in a web view inside the iPad app:** typing and scrolling would be Safari's.
