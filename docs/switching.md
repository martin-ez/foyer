# Switching to the new app

How the household moves from today's app to the [new one](../decisions/how-is-foyer-being-rebuilt-around-documents.md), all on one day, and how it goes back. Each step is safe to stop at, and to run again. Today's store is kept as it was, frozen, for two weeks. Then today's app is removed (#1053), and there's no going back.

Only the owner switches, from the command line:

1. Set `RESTORE_TOKEN` and `FOYER_BACKEND_URL`, as for [restoring](deploying.md#restoring).
2. Run `pnpm --filter @foyer/server switch-app status`, which changes nothing. It says which app opens, whether today's Foyer is frozen, how many devices have it open, and why the household can't switch yet. After the switch, it says how far Google Calendar is.

The other steps are `copy`, `freeze`, `unfreeze`, `switch`, `google` and `go-back`, in place of `status`. Each asks before it changes anything; `--yes` skips the question.

## The day before

- **Try it all on a preview,** with the household's latest copy, as [below](#trying-it-first).
- **Check the free plan.** Converting writes every row again, which counts towards the 100,000 rows written a day. Turning on Google Calendar writes a few more for each event and person. Look at Usage, and don't convert on the preview on the day itself.

## On the day

1. **Send everything.** Open today's Foyer on every device, and wait until the account menu says "Up to date" with nothing "not saved yet". From two minutes before the freeze until step 9 is done, nobody changes events in Google Calendar: Foyer wouldn't see it.
2. **Copy:** `switch-app copy` copies today's store to R2 now, and says the copy's name once it's done, such as `2027-01-10`, or `2027-01-10-2` when that day has one already.
3. **Freeze:** `switch-app freeze`. Everyone can still read Foyer, and a line at its top says that it's moving. What someone changes stays on their device, and a capture from the Shortcut says to try again in a few minutes. It refuses while something still waits to be written to Google: wait a minute and run it again, or add `--anyway` to leave that unwritten.
4. **Convert:** `pnpm --filter @foyer/server convert`, as [Deploying](deploying.md#converting-to-the-new-app) explains. If a check fails, stop here: the household can't switch. Run `switch-app unfreeze`, and everyone goes on in today's Foyer as if nothing had happened.
5. **Look at the report:** each member opens `/conversion.html`, and the new app at `/new`, before the switch. To stop, unfreeze. What was tried at `/new` is replaced by the next conversion.
6. **Switch:** `switch-app switch`. The new app opens at Foyer's usual address for everyone:
   - A device that has today's Foyer open changes over by itself, once nobody is typing and nothing is open over the view. One that's closed does at its next open.
   - Everyone stays signed in, and the Shortcut goes on working with the same key and address. Its captures go to the new app's Inbox.
   - Links to `/new/…` lead to the usual address.
7. **Look around** on each device. If something a device did was never sent, Today has a row at its top that says so, such as "3 changes weren't sent before the switch". It lists them in words. Do again what still matters, and tick each off.
8. **The iPad's app** still opens today's Foyer, only to read, until the new one is installed over it. With the iPad awake and on the Wi-Fi, run `pnpm --filter @foyer/client ipad refresh --now` on the Mac, which asks the household which app it uses. If the iPad still has the trial's app, [put today's back](installing.md#the-trial-week) first. Otherwise the Mac's job installs it within 6 hours, as [Installing](installing.md#which-app-it-installs) says. The new app opens still signed in, downloads the household, and lists what the iPad never sent, as in step 7.
9. **Turn on Google Calendar,** last: `switch-app google`. Nobody has to connect again, unless Google had stopped letting Foyer in.
   - Everyone connected in today's Foyer gets a new calendar called Foyer in their Google account, with a copy of each event with a time that they see, past ones too, and of tasks with a time from that day on. The other calendars they chose to see show again.
   - Run `switch-app status` until it no longer says that something is still to make or write, which takes a few minutes. If it says that someone has to connect again, they do it in Settings.
   - **From then on, change events in the calendar called Foyer.** The old calendars stay as they were, and Foyer doesn't read them any more, so each event shows twice in Google. Everyone hides the old ones there, by unticking them. Don't delete them until the two weeks are over: going back uses them.
   - **What isn't copied:** all-day events, which only show in Foyer from now on, and what was only in Google: guests, places, reminders and the formatting of descriptions. The old calendars keep them all.

The new app's store is copied every week from then on, starting the next night, as [Deploying](deploying.md#backups) explains. `switch-app copy` now copies that one, for a copy before then.

Then run [the day's checks](release-checks.md#on-the-day-of-the-switch), and write the date for removing today's app, two weeks later, in #1052. Run [the others](release-checks.md#in-the-two-weeks-after) while going back is still possible. A device that never opens in those weeks loses what it didn't send.

During those weeks:

- **Never convert again.** It would replace everything written since the switch, so the backend refuses.
- **Restoring** only reaches the new app's store, and never undoes the switch. To restore today's, go back first.
- **Leave Google Calendar on** in the new app's Settings, unless you mean to end Foyer's access to that account. Today's Foyer would lose it too, and that person would connect again after going back.

## Going back

`switch-app go-back`, any time in the two weeks. Today's Foyer opens at the usual address again, as it was when it was frozen, and can be changed again:

- **Devices** change over by themselves, once what they wrote in the new app is sent.
- **The iPad** goes on opening the new app until today's is installed over it, and doesn't say that the household went back. Run `pnpm --filter @foyer/client ipad refresh --now` on the Mac at once, or its job does it within 6 hours. Write nothing on the iPad until then: it would stay in the new app's store, which today's app doesn't read. Today's app then opens with what it kept, and catches up.
- **What was written since the switch** isn't copied back. Each member opens `/since-the-switch.html` for a list of what they can see that was added, changed, ticked or deleted since, and adds what still matters by hand.
- **Signing in:** anyone who signed in since the switch signs in once more. Everyone else stays signed in, and a member who joined since joins again.
- **Changes from before the switch that a device never sent** are sent now, but for those ticked off. A device that has to sign in again loses them.
- **Google Calendar** goes on with the old calendars, both ways:
  - The calendars called Foyer are deleted, with any guests, places or reminders added in them. What was changed in them since the switch is read first, and is in the same list. If Google can't be reached, going back doesn't wait: they're deleted later, and `switch-app status` says how many are left.
  - An old calendar that was deleted meanwhile is made again, with its events, but not its repeating ones: Foyer can't write those back.
  - Someone who first connected in the new app connects again in today's.
  - After loading a copy into the new app, have everyone connect Google again before going back. Otherwise the calendars called Foyer aren't read or deleted, and each person deletes theirs by hand.
- **A copy that's being loaded** into the new app has to be finished first: run the restore script again until it's done.

The new store keeps what it has until the next conversion replaces it, and still opens at `/new`. To switch again, start from the freeze.

## Trying it first

On a preview of a branch, with the `preview: copy` label or `--copy latest`, as [Deploying](deploying.md#previewing-a-branch) explains. Never connect Google Calendar in today's app there; the new app refuses to. A copy holds no access to anyone's Google account, so the `google` step connects nobody. Then give the preview a restore token of your own with `pnpm --filter @foyer/server exec wrangler preview secret put RESTORE_TOKEN --name preview`, set `FOYER_BACKEND_URL` to the preview's address, and take the steps from the freeze. The preview makes no copies.

On your computer, with the local household: set `RESTORE_TOKEN` in `apps/server/.dev.vars`, start the local backend again, and set `FOYER_BACKEND_URL` to `http://localhost:8787`.
