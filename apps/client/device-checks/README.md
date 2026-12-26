# Checks on real devices

What only people can check: real phones and a real iPad, two people at once, and real Google accounts. File what fails as an issue.

**A** has the iPad and a phone, and **B** a phone. Both are members of the household. Checks 1 to 7 are on your own Foyer, in two spaces A makes and archives afterwards: "Release checks", which is shared, and "Private checks", which isn't. Check 8 is on a preview, since it loses what was written.

## 1. Every device

Install the latest `main` on the iPad, with `pnpm --filter @foyer/client ipad refresh --now` on the Mac.

- **Open Foyer on every device.** Each opens, still signed in.
- **Capture a task with the iOS Shortcut.** It's in A's Inbox within a few seconds.

## 2. Google Calendar

A and B both have it on, and look at the calendar called Foyer in their own Google account. Keep Foyer open on a phone: with it closed everywhere, a change in Google can take 15 minutes to arrive, rather than a minute or two.

- **What's there:** compare two weeks with Foyer. Each has everything they can see that has a time, repeats included, and nothing of the other's private spaces.
- **Foyer to Google:** A adds an event with a time to "Release checks", then changes its title and time. Both accounts show it as it is now.
- **Google to Foyer:** B changes that event's title and time, and writes a description. Foyer and A's account show all three, with the description only to read in Foyer.
- **New in Google:** A adds an event to the Foyer calendar. It's in A's Inbox, and B sees nothing of it.
- **Private, then shared:** A adds an event to "Private checks", then moves it to "Release checks". It's only in A's account at first, then in both.
- **A repeating event:** A adds a weekly one. In Google, B moves one date, then another with **This and following events**. Everyone sees each date once, where B put it.
- **Deleting in Google:** A gives a task a time, and B deletes its event, and the first event too. The event is gone everywhere, and the task is still in Foyer, without its date.
- **Other calendars:** in Settings, A turns one on. Only A sees its events, in the week and the day, and in the month once **Show them in the month** is on.
- **A week after connecting:** A and B each change an event. Both arrive, and nobody's Settings says "Google has stopped letting Foyer in".

## 3. The weekly copy

- **Look in the `foyer-backups` bucket,** a week or more after the first deploy or the last copy. `documents/` has a copy no more than a week old, with a `manifest.json`.

## 4. Signing in

On A's phone, with nothing waiting to be sent, since signing out deletes what the phone keeps.

- **Sign out.** The phone shows the sign-in page, and the iPad stays signed in.
- **Sign in with an account that isn't on the list.** Foyer says "That Google account isn't part of this household. Try another one."
- **Sign in as A,** close Foyer and open it again. Everything is there, still signed in.

## 5. Writing together

A and B on their phones, in the same document of "Release checks".

- **Each types a line,** slowly. The other sees the words as they're typed, with a caret in their colour.
- **B taps the line A is typing in,** and again once A has left it. Foyer says A is writing there, then lets B write.
- **While B types, A ticks another line and drags a third past it.** B sees both, and doesn't lose a letter or the caret.
- **A shares a space** that has two lines in it, one a task for today, from its three dots, with **Who sees it**, then **Everyone**. B finds nothing of it before. Foyer asks A first and names B, who then has all of it without reloading.

## 6. Phones offline

On the same phones, with nothing waiting to be sent.

- **B turns on airplane mode, A ticks a task, and B turns it off.** B sees the tick within half a minute, and the other way round.
- **B turns on airplane mode, closes Foyer and opens it.** It opens at once with everything. B ticks a task, adds a line and a photo, and taps old words, which Foyer says can't change. **Offline**, at the top, says how many changes wait.
- **B closes Foyer, turns airplane mode off and opens it.** A sees the tick, the line and the photo, each once.
- **B types in the middle of an old line, goes offline, and types until the line closes.** A waits until Foyer lets them change it too, up to two minutes. Back online, both see A's words in the line, and what B typed right under it.

## 7. The iPad

A on the iPad, with B's phone beside it.

- **Layouts:** hold it sideways, then upright, with a space and one of its items open. Both stay open side by side. In a narrow window, one shows at a time, with the menu behind a button.
- **The keyboard on the screen:** write in the middle of a long document, in its last line, in a title, in an amount of a Budget draft and in Search, and give the last line a date. Nothing jumps, and neither the keyboard nor the toolbar covers what's being written.
- **A hardware keyboard:** write a few lines, then hold ⌘. No letter is lost, and the shortcuts listed work.
- **Holding and dragging:** a line to another place, a row to another space in the menu, something on the calendar to another time, and its end to make it longer. Each follows the finger, stays where it's let go, and is there on B's phone.
- **Photos:** add two, open one, zoom in, and swipe to the other. They're the right way up, and on B's phone.
- **Offline:** as B's second check in 6. B sees everything within half a minute of the iPad being back.

## 8. Rolling back

The tests only have a stand-in for this. On both phones, in the browser, with [a preview](../../server/README.md#previewing-a-branch) of `main` with empty data:

1. Give the preview a token, with `pnpm --filter @foyer/server exec wrangler preview secret put RESTORE_TOKEN --name preview`. In your shell, set `RESTORE_TOKEN` to the same, and `FOYER_BACKEND_URL` to the preview's address.
2. A makes a shared space there and adds a task to it. Once both phones show it, note the time with `date -u +%FT%TZ`, and wait a minute.
3. B ticks the task. A turns on airplane mode and adds a line.
4. Run `pnpm --filter @foyer/server restore --at <time>`, check that it names the preview's address, and go on. Then A turns airplane mode off.

Within half a minute, both phones show the task without its tick, and A's line, without reloading or signing in. B ticks the task again, and A sees it.

Afterwards, clear both variables from your shell, so no later command reaches the wrong Foyer.
