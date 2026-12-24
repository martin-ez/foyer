# Installing

How Foyer gets onto the household's devices: the iPad app from the owner's Mac, and the web app on phones and computers.

## The iPad

The iPad app is installed from the owner's Mac and signed by the owner's free Apple account. Apple's signature on it lasts 7 days. After that, the app stays on the iPad, with everything it keeps, but doesn't open until it's installed again. A job on the Mac does that every few days, over Wi-Fi, and installs the latest `main` each time, so the iPad also keeps up with the household's Worker, which Workers Builds deploys from `main` too.

### Once: the Mac and the iPad

1. **Xcode, signed in to the owner's Apple account,** in Xcode's Settings, under Accounts. The account's free team, shown as a Personal Team, signs the app. Run `defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier` and take the `teamID` listed with `teamType = "Personal Team"`. Always sign with the same team: the iPad keeps its sign-in in a place only that team's apps can read.
2. **The iPad, paired with the Mac.** Plug it in and trust the Mac. In Xcode, open Window, then Devices and Simulators, choose the iPad and turn on **Connect via network**. From then on the Mac reaches the iPad over Wi-Fi whenever both are on the same network and the iPad is awake.
3. **The settings,** in `apps/client/.env.local`, which git ignores:

   ```sh
   EXPO_PUBLIC_BACKEND_URL=https://foyer.<subdomain>.workers.dev  # the household's address
   APPLE_TEAM_ID=<the Personal Team's id>
   IPAD=<the iPad's name>  # only when several iPads are paired with the Mac
   ```

4. **The first install,** `pnpm --filter @foyer/client ipad install`, with the iPad unlocked. The iPad then asks for two things once:
   - **Developer Mode,** in the Settings app, under Privacy & Security. Turning it on restarts the iPad. Run the install again afterwards.
   - **Trusting the Apple account,** in the Settings app, under General, then VPN & Device Management. Until then the app says it comes from an untrusted developer.

### Keeping it installed

`pnpm --filter @foyer/client ipad schedule` sets up the job, then installs the app at once unless it was installed less than 4 days ago:

- **Every 6 hours,** the job looks at when the installed app's signature ends. Once less than 3 days are left, it fetches `main`, builds the release build, signs it with a new signature from Apple, and installs it on the iPad. The iPad keeps everything it keeps, as [What the iPad keeps](#what-the-ipad-keeps) says.
- **When `main` doesn't build,** it installs the last commit it installed of the same app again, with a new signature, unless that one came from a checkout with uncommitted changes.
- **When the iPad isn't reachable,** asleep or away, it tries again 6 hours later. With 3 days of margin, the iPad only has to be home and on the Wi-Fi once in a while.
- **When the signature has less than a day left,** a failed renewal shows a notification on the Mac, with what went wrong. So does every failure only the owner can fix, such as Xcode no longer being signed in: Apple ends Xcode's session now and then, and the notification says to sign in again.

The Mac must be awake and logged in for the job to run: it runs as soon as the Mac wakes, and keeps it awake while it builds. The job builds in a checkout of its own, `~/Library/Application Support/Foyer/checkout`, so it never touches yours, and keeps a copy of the settings: run `schedule` again after changing them.

The other commands, each run as `pnpm --filter @foyer/client ipad <command>`:

- **`status`** says whether the job is on, which app and commit is installed, and until when it's signed.
- **`refresh --now`** installs the app the household uses at once, through the job's checkout: the latest `main`, or the last commit of today's app just after going back.
- **`install`** builds your checkout, as it is, and installs it at once, such as for the [release checks](release-checks.md). The job carries on from its signature. It builds the app the household uses, unless `EXPO_PUBLIC_IPAD_APP` chooses: `new` for the new app, or empty for today's. The job goes back to the household's app at its next run.
- **`unschedule`** stops the job. The app keeps opening until its signature ends.
- **`trial`** and **`today`** install the new app for [the trial week](#the-trial-week), and put today's back.

The job says what it did in `~/Library/Logs/Foyer/ipad.log`, and the output of the last build is in `ipad-build.log` beside it.

### Which app it installs

At each run, the job also asks the household's Worker which app the household uses, today's or the [new one](../decisions/how-is-foyer-being-rebuilt-around-documents.md), and installs that one, always over the other, never beside it:

- **After [the switch](switching.md),** it installs the new app without waiting for the signature to end. The new app keeps the iPad signed in, and leaves everything today's app keeps where it is.
- **After [going back](switching.md#going-back),** it installs today's app in the same way, from the commit of today's app it installed last, which is known to work on this iPad. Only if that one doesn't build does it take `main`.
- **When the Worker doesn't answer,** it keeps to the app installed last.
- **When the other app can't be installed,** a notification on the Mac says so, unless the iPad is only asleep or away.
- **During [the trial week](#the-trial-week),** it keeps to the trial's app, whichever the household uses, until `ipad today` ends the trial.

### What the iPad keeps

Installing the app again keeps everything it keeps: its copy of the household, its unsent changes and its sign-in ([What devices keep offline](../decisions/what-do-devices-keep-offline.md)). So does a signature that ends: the app doesn't open, but nothing is lost, and it opens again once it's installed.

Two things lose it:

- **Deleting the app** from the iPad loses its unsent changes and signs it out.
- **Installing it any other way** than these commands or Xcode: re-signing apps such as SideStore or AltStore change the app's identity, so the iPad gets a second, empty app.

A development build installed on the iPad, as [Development](development.md) explains, is the same app: the job replaces it with a release build at its next renewal. Run `unschedule` while you need one there, and `schedule` once you're done.

### The trial week

For the trial week, the [new app](../decisions/how-is-foyer-being-rebuilt-around-documents.md) is installed over today's, calling the preview, which holds a copy of the household. Until today's app is put back, use today's Foyer in the iPad's browser.

The trial's app keeps its sign-in, its copy and its unsent changes apart, where neither today's app nor the new app after the switch looks for them. So nothing from the trial reaches the household. What today's app keeps stays on the iPad, and is there again afterwards. That's also why the trial's app never lists what today's app didn't send: ticking it off would delete it for real.

To start:

1. **Deploy the preview,** as [Previewing a branch](deploying.md#previewing-a-branch) explains.
2. **Open today's Foyer on the iPad** and wait until the account menu says "Up to date". Anything not sent yet stays on the iPad, but only reaches the household once today's app is back.
3. **On the Mac, check out the commit the preview was deployed from,** with nothing uncommitted, and with the job [scheduled](#keeping-it-installed).
4. **Install it,** with the iPad unlocked: `pnpm --filter @foyer/client ipad trial`. It calls `https://preview-foyer.<subdomain>.workers.dev`, beside the household's address. For another preview, add its address at the end.
5. **Open Foyer on the iPad and sign in** with Google, as one of the preview's `HOUSEHOLD_MEMBERS`.

During the week, the job renews the trial's app from the same commit, not from `main`. `ipad status` says that a trial is on, and which address it calls. To start over with a fresh copy, sign out on the iPad first, then take the steps again.

To put today's app back:

1. **Sign out of the trial's Foyer,** in its Settings. That deletes its copy from the iPad, with anything it never sent.
2. **Install today's app,** with the iPad unlocked: `pnpm --filter @foyer/client ipad today`. It installs the latest `main`, which the job renews from then on.
3. **Open it.** It's still signed in, since a session lasts 90 days without use, and it sends what was waiting.

## Phones

Phones use the web app, installed on the home screen:

- **iPhone:** open the household's address in Safari, tap Share, then **Add to Home Screen**.
- **Android:** open the household's address in Chrome, and install it from Chrome's menu.

It then opens from its own icon, without the browser's bars. Sign in from the icon. It keeps its files on the phone and opens from them at once, signed in, even without a connection: the capture then takes tasks offline and sends them once the phone is back online. It picks up each deploy in the background and switches to it the next time it's out of sight, unless something is open or being typed.

A phone keeps the icon it was installed with: an iPhone always does, and Chrome on Android does unless the new one looks almost the same. An iPhone also keeps the look of the status bar, and Android the colour under its gesture bar, which Chrome renews by itself, usually within a day of opening Foyer. To renew them at once, after the new version is deployed:

1. **Open Foyer** and wait until it says nothing about being offline or changes still to send. On an iPhone, removing it deletes everything it kept.
2. **Remove it:** delete it from an iPhone's home screen, or uninstall it on Android.
3. **Open the household's address** in Safari or Chrome, reload it once, and add it again as above. Sign in again if it asks.

## Computers

Computers open the household's address in a browser.
