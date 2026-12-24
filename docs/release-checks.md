# Release checks

The checks that agents can't do, before the household moves to the [new app](../decisions/how-is-foyer-being-rebuilt-around-documents.md): real phones and a real iPad, two people at once, and real Google accounts. Agents check everything else with the tests and the web and simulator checks, as [Development](development.md) explains.

They're run in two rounds:

1. **[In the trial week](#in-the-trial-week),** on a copy of the household's data, on the preview. Nothing done there reaches the household.
2. **[On the day of the switch](#on-the-day-of-the-switch),** on the household's own Foyer: what a copy can't show, above all Google Calendar.

Each check says what to do and what passes. Note the results as [Recording the results](#recording-the-results) says, and file each failure as an issue.

The checks call one person A, who has the iPad and a phone, and the other B, on their own phone. Both are members of the household.

## In the trial week

### Before it starts

- **The preview** holds a fresh copy, from the `preview: copy` label or `--copy latest`, as [Previewing a branch](deploying.md#previewing-a-branch) says. The switch below converts it: converting it before too would write every row twice, out of the free plan's 100,000 a day. The previews' `HOUSEHOLD_MEMBERS` lists A's email and B's before it's deployed. Don't preview another branch until the week is over: it replaces everything written in the trial.
- **The iPad** has the new app, calling the preview, as [Installing](installing.md#the-trial-week) says.
- **Two Google accounts that aren't members:** one that stays off the allowlist, and a spare one to add to it and remove.

Start with the switch, so that the week is spent in the new app at the preview's usual address. Until then, the Shortcut adds to today's app, and a rollback reaches only today's store.

### 1. The switch

Open the preview on both phones, in today's app, and sign in. Then set the restore token and take the steps from the freeze to the switch, as [Trying it first](switching.md#trying-it-first) says. Leave out the step for Google Calendar, which a copy can't connect to.

- **A change that's never sent:** between the freeze and the switch, B adds a task in today's app. The phone keeps it, since the household takes no changes then.
  - **Passes when** after the switch, a row on Today on B's phone says "1 change wasn't sent before the switch", its page lists the task in words, and the row is gone once B ticks it off.
- **The report:** A and B each open `/conversion.html`.
  - **Passes when** every check in it passed, and nothing either of them looks for is missing. Repeating events are listed as separate ones, since a copy can't read their rules from Google.
- **Changing over:** leave today's app open on A's phone during the switch, with nothing open over the view.
  - **Passes when** the new app opens there by itself, with A still signed in.

Then add the preview to both phones' home screens, and use it from there.

### 2. Signing in with Google

- **On the iPad,** sign in as A, then close Foyer from the app switcher and open it again.
  - **Passes when** Foyer opens on the household, and opens again still signed in.
- **Signing out** on A's phone, in Settings.
  - **Passes when** the phone shows the sign-in page, and the iPad stays signed in.
- **Not on the allowlist:** sign in on A's phone with the account that isn't on it. Then sign in as A again.
  - **Passes when** Foyer says "That Google account isn't part of this household. Try another one.", and doesn't open for it.
- **Removed from the allowlist,** only ever on the preview, since leaving the household can't be undone: set the preview's list with the spare account's email added, using `pnpm --filter @foyer/server exec wrangler preview secret put HOUSEHOLD_MEMBERS --name preview`, and sign in with that account on A's phone. Then set the list without it, and open Foyer on the phone again.
  - **Passes when** the phone is signed out, and signing in again with that account is refused.

### 3. Writing together

A and B each on their phone, with the same document of a shared space open.

- **Words as they're typed:** A types a line, slowly, then B types another.
  - **Passes when** each sees the other's words appear as they're typed, with a caret in the other's colour.
- **The same line:** while A types in a line, B taps its words. A then goes to another line, and B taps it again.
  - **Passes when** Foyer first tells B that A is writing there, and then lets B write.
- **Around someone who's writing:** while B types in a line, A ticks another and drags a third past B's.
  - **Passes when** B sees both within a few seconds, and goes on typing without losing a letter or the caret.
- **Sharing a space:** A makes a space and writes two lines in it, one of them a task for today. B looks for them in the menu, on Today and in Search. Then A taps the space's name, opens **Who sees it** in the toolbar, and chooses **Everyone**.
  - **Passes when** B finds nothing of it before, Foyer asks A first and names B, and B then has the space with everything in it, without reloading.

### 4. Phones offline

- **Ticking while the other is offline:** B turns on airplane mode, A ticks a task, and B turns airplane mode off. Then the other way round.
  - **Passes when** each task shows ticked on the phone that was offline within half a minute of being back, without reloading.
- **Adding offline:** B turns on airplane mode, closes Foyer and opens it from the home screen. Then B ticks a task, adds a line and a photo, taps words that were already there, and taps **Offline** at the top.
  - **Passes when** Foyer opens at once with everything it had, takes the tick, the line and the photo, says that words already there can't change, and says how many changes are waiting on the phone.
- **Back online:** B closes Foyer, turns airplane mode off and opens it again.
  - **Passes when** A sees the tick, the line and the photo within half a minute, each once.
- **The same words, apart:** B types in the middle of a line that's already there, turns on airplane mode mid-sentence, and goes on typing until Foyer notices, which closes the line. A waits until Foyer lets them write in it, up to a minute or two, and changes it too. Then B turns airplane mode off.
  - **Passes when** both see A's words in the line, and everything B typed until it closed in a line of its own right under it.

### 5. The iPad

A on the iPad, with B's phone beside it to see that what A does arrives.

- **Its layouts:** hold the iPad sideways, then upright, with a space and one of its items open. Then share the screen with another app, with Foyer in a narrow window.
  - **Passes when** both documents stay open side by side, next to a strip of icons, each way it's held. In the narrow window, Foyer shows one document at a time, with the menu behind a button at the top left, as on a phone.
- **Typing on the screen's keyboard:** write in a line in the middle of a long document, in its last line, in a title, in an amount of the Budget and in Search. In the last line, also give it a date from the toolbar.
  - **Passes when** nothing jumps as the caret comes in or leaves, the caret is where the finger tapped, the toolbar sits on the keyboard, neither covers what's being written, and everything in the date's panel can be tapped.
- **Typing on a hardware keyboard:** write a few lines, then hold Cmd.
  - **Passes when** no letter is lost, the toolbar is at the foot of the column, and the shortcuts that iPadOS lists work.
- **Holding and dragging:** hold a line and drag it to another place, a row to another space in the menu, something on the calendar to another time, and its end to make it longer.
  - **Passes when** each lifts with a light tap, follows the finger without stuttering, stays where it's let go, and is there on B's phone.
- **Photos:** add two photos to a document from the iPad's own picker. Open one, zoom in, and swipe to the other.
  - **Passes when** both show the right way up, zoom under the fingers, and are on B's phone.
- **Offline:** turn on airplane mode, close Foyer from the app switcher and open it again. Tick a task, and add a line and a photo. Then turn airplane mode off.
  - **Passes when** Foyer opens at once with everything it had and takes all three, and B sees them within half a minute of the iPad being back.

### 6. The Shortcut

On A's phone, an iPhone, with a second Shortcut, so the household's own stays as it is.

- **Capturing:** make a key in the preview's Settings, build the Shortcut as [Capturing from a Shortcut](capturing-from-a-shortcut.md) says, and capture a task with it.
  - **Passes when** the task is in A's Inbox on the iPad within a few seconds, and the Shortcut shows no error.

Delete that Shortcut at the end of the week.

### 7. Rolling back

At the end of the week, since a rollback loses what was written after it. The restore token and `FOYER_BACKEND_URL` are still set from [the switch](#1-the-switch).

- **Rolling back:** open Foyer on the iPad and on B's phone, and add a task. Once both show it, note the time, such as with `date -u +%FT%TZ`, and wait a minute. Tick the task on the phone, and wait until the iPad shows it ticked. Turn on airplane mode on the iPad, and add a line to a document that's been there all week. Roll back to the noted time with `pnpm --filter @foyer/server restore --at <time>`, then turn airplane mode off.
  - **Passes when** both show the task unticked within half a minute, without anyone reloading or signing in, and the line added offline is on both.
- **After it:** tick the task again on the iPad.
  - **Passes when** the phone shows it ticked within a few seconds.

This says nothing about events in Google Calendar, which a copy can't connect to. After a restore of the household, Google stays right about them: once a member's Google Calendar is connected, whatever was deleted, added or changed in it since that moment comes back, as [Restoring](deploying.md#restoring) says.

### 8. Going back

Last, because it ends the trial. Going back is only ever tried here, not on the household's Foyer.

- **On the phones:** leave the new app open on both, and run `switch-app go-back`, as [Going back](switching.md#going-back) says.
  - **Passes when** today's app opens on both by itself, as it was at the freeze, and can be changed again.
- **What was written since:** A and B each open `/since-the-switch.html`.
  - **Passes when** each finds what they remember writing in the week, and nothing of the other's private spaces.
- **On the iPad:** put today's app back, as [Installing](installing.md#the-trial-week) says.
  - **Passes when** it opens the household's own Foyer, with nothing from the trial, on the iPad or on anyone's phone.

## On the day of the switch

On the household's own Foyer, once [the switch's last step](switching.md#on-the-day) has turned on Google Calendar and `switch-app status` says that nothing is left to make or write. For what the checks add, A makes a shared space called "Release checks" and a private one called "Private checks". Archive both afterwards.

### 9. Every device

- **Signed in:** open Foyer on each device the household uses.
  - **Passes when** each opens the new app at the usual address, without signing in again.
- **The iPad:** install the new app, with `pnpm --filter @foyer/client ipad refresh --now` on the Mac.
  - **Passes when** it opens still signed in, and lists what today's app never sent from it, if there was anything.
- **The Shortcut** that A already had, unchanged: capture a task with it.
  - **Passes when** the task is in A's Inbox in the new app within a few seconds.

### 10. Google Calendar

A and B with Google Calendar on in Settings, each looking at the calendar called Foyer in their own Google account. Keep Foyer open on a phone meanwhile: with it closed everywhere, changes made in Google can take 15 minutes to arrive.

- **What was copied:** compare this week and the next in Google with Foyer.
  - **Passes when** each person has one calendar called Foyer, with everything they can see that has a time, repeating events included, and nothing from the other's private spaces.
- **From Foyer to Google:** A adds an event with a time to "Release checks", then changes its title and its time.
  - **Passes when** both Google accounts show it, as it is now, within a minute or two.
- **From Google to Foyer:** in Google Calendar, B changes that event's title and time, and writes a description.
  - **Passes when** Foyer and A's Google account show all three within a minute or two. In Foyer, the description is over the event's document, "From Google, only to read".
- **New in Google:** A adds an event to the calendar called Foyer in Google Calendar.
  - **Passes when** it's in A's Inbox in Foyer within a minute or two, and B sees nothing of it.
- **Private, then shared:** A adds an event with a time to "Private checks", and later moves it to "Release checks".
  - **Passes when** it's only in A's Google account at first, and in both after the move.
- **A repeating event:** A adds a weekly event to "Release checks". In Google Calendar, B moves one of its dates, then moves another with **This and following events**.
  - **Passes when** Foyer and A's Google account show each date once, where B put it.
- **Deleting in Google:** A gives a task in "Release checks" a time. Once it's in Google, B deletes its event there, and the event from the first checks too.
  - **Passes when** the event is gone from Foyer and from A's Google account, and the task is still in Foyer, without its date.
- **Someone's other calendars:** in Settings, A opens **Other calendars** and turns one on, after connecting again there if Foyer asks.
  - **Passes when** its events show on A's calendar in Foyer, only to read, and not on B's.
- **A week later:** at least 7 days after the switch, A and B each change an event in Foyer.
  - **Passes when** both show in Google within a minute or two, and nobody's Settings says "Google has stopped letting Foyer in".

### 11. The first copy

- **The morning after the switch,** look in the `foyer-backups` bucket, in the Cloudflare dashboard.
  - **Passes when** `documents/` holds a copy with that day's date or the day before's, in UTC, with a `manifest.json`, which is written last.

## Recording the results

Fill in the list for the round, in a comment: the trial week's on #33, and the day of the switch's on #1052. File each failure as an issue that links the comment.

```md
**In the trial week**

Commit: <commit the preview runs>
iPad: <model>, iPadOS <version>
Phones: <model>, <system and version> (A); <model>, <system and version> (B)

- [ ] 1. The switch: a change that's never sent, the report, changing over
- [ ] 2. Signing in with Google: on the iPad, signing out, not on the allowlist, removed from the allowlist
- [ ] 3. Writing together: words as they're typed, the same line, around someone who's writing, sharing a space
- [ ] 4. Phones offline: ticking while the other is offline, adding offline, back online, the same words apart
- [ ] 5. The iPad: its layouts, the screen's keyboard, a hardware keyboard, holding and dragging, photos, offline
- [ ] 6. The Shortcut: capturing
- [ ] 7. Rolling back: rolling back, after it
- [ ] 8. Going back: on the phones, what was written since, on the iPad

Failures: <each check that failed, what happened, and its issue>
```

```md
**On the day of the switch**

Commit: <commit on main>
iPad: <model>, iPadOS <version>
Phones: <model>, <system and version> (A); <model>, <system and version> (B)

- [ ] 9. Every device: signed in, the iPad, the Shortcut
- [ ] 10. Google Calendar: what was copied, from Foyer to Google, from Google to Foyer, new in Google, private then shared, a repeating event, deleting in Google, someone's other calendars, a week later
- [ ] 11. The first copy: the morning after

Failures: <each check that failed, what happened, and its issue>
```
