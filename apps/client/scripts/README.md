# The iPad app on your iPad

`ipad.mjs` installs the iPad app from a Mac, signed by a free Apple account. That signature lasts 7 days, after which the app doesn't open until it's installed again. So a job on the Mac installs the latest `main` every few days, over Wi-Fi. Nothing on the iPad is lost, even when the signature ends first.

The other scripts here say what they do in their first lines.

## Set it up

You need Xcode 26 or later and CocoaPods, and [your Foyer deployed](../../../SETUP.md).

1. **Give the app an id of your own.** Apple lets only one team use an id, and this one is taken. Pick one, such as `com.example.foyer`, put it in place of the old one everywhere, and merge that to your `main`:

   ```bash
   git grep -lz io.github.martin-ez.foyer -- apps .github ':!*.md' \
     | xargs -0 perl -pi -e 's/io\.github\.martin-ez\.foyer/com.example.foyer/g'
   ```

2. **Sign in to Xcode** with your Apple account, in its Settings, under Accounts. Then find the id of your Personal Team, the `teamID` beside `teamType = "Personal Team"`:

   ```bash
   defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier
   ```

   Always sign with the same team: the iPad keeps its sign-in where only that team's apps can read it.
3. **Pair the iPad.** Plug it in and trust the Mac. In Xcode, under **Window > Devices and Simulators**, turn on **Connect via network** for it.
4. **Write the settings** in `apps/client/.env.local`, which git ignores:

   ```sh
   EXPO_PUBLIC_BACKEND_URL=https://foyer.<subdomain>.workers.dev
   APPLE_TEAM_ID=<your team's id>
   IPAD=<the iPad's name>  # only when several are paired
   ```

5. **Install it,** with the iPad unlocked:

   ```bash
   pnpm --filter @foyer/client ipad install
   ```

   In the iPad's Settings, turn on **Privacy & Security > Developer Mode**, which restarts it, and install again. Then trust your account under **General > VPN & Device Management**.
6. **Keep it installed:**

   ```bash
   pnpm --filter @foyer/client ipad schedule
   ```

## Keep it installed

The job looks every 6 hours, and renews the app once less than 3 days of its signature are left. The Mac has to be awake and logged in, and the iPad awake on the same Wi-Fi. If `main` doesn't build, it installs the last commit that worked. A notification on the Mac says when only you can fix something, such as when Xcode wants you to sign in again.

It builds in a checkout of its own, with a copy of your settings, so run `schedule` again after changing them. Its log is `~/Library/Logs/Foyer/ipad.log`.

Each of these is `pnpm --filter @foyer/client ipad <command>`:

| Command | What it does |
| --- | --- |
| `status` | Says whether the job is on, what's installed, and until when it's signed |
| `refresh --now` | Installs the latest `main` at once |
| `install` | Installs your checkout as it is. The job goes back to `main` at its next renewal |
| `unschedule` | Stops the job, such as while you try a development build on the iPad |
| `trial`, `end-trial` | Tries a preview, as below |

**What loses the iPad's unsent changes:** deleting the app, or installing it in a way that changes its id, such as with SideStore or AltStore.

## Try a preview

A trial puts [a preview](../../server/README.md#previewing-a-branch) on the iPad in place of your Foyer, and keeps everything it stores apart. Meanwhile, use your own Foyer in the iPad's browser.

1. Open Foyer on the iPad and wait until its menu no longer says "Offline", so that nothing is left to send.
2. On the Mac, check out the commit the preview was deployed from, with nothing uncommitted and the job scheduled.
3. Run `pnpm --filter @foyer/client ipad trial`, and sign in on the iPad.

To go back, sign out of the trial in its Settings, which deletes its copy, then run `pnpm --filter @foyer/client ipad end-trial`. Your own Foyer is there again, still signed in.
