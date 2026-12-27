# The Android emulator

How to run the native app on Android, and the flows that check it there. It opens, signs in and is typed in like the iPad's. [Its native module](../modules/documents/README.md) says what does nothing there yet, so phones still use the web app.

## Run the app

With a JDK 17 or later, and Android Studio's SDK where `ANDROID_HOME` says, start an emulator and [the backend](../../server/README.md#run-it-locally), then:

```bash
adb reverse tcp:8787 tcp:8787
pnpm --filter @foyer/client android
```

The first line lets the app find the backend at `localhost`. The second builds the app, installs it and opens it from Expo's development server. Build again after changing native code. After changing `app.json` or a package with native code, delete the generated `android/` first.

- **On a phone,** turn on USB debugging in its developer options, plug it in, and run the same, with `--device` at the end to choose it. It reaches this computer over the cable, so run the first line again after plugging it back in.
- **If `.env.local` names another backend,** put `EXPO_PUBLIC_BACKEND_URL=http://localhost:8787` before the second line.
- **Sign in** with "Sign in without Google", which only development builds have.
- **Allow the app to find devices nearby** when it asks, which only development builds do.

## Run the flows

With the app installed on the emulator, and the backend and Expo's server running:

```bash
pnpm --filter @foyer/client check-android-emulator
```

It runs [the iPad's flow of typing](../ios-checks/typing.yaml). Name another to run that instead. Only `typing.yaml` finds everything by its text, so the rest need work first. Screenshots go in `screenshots/`, and what failed in `results/`. The script never runs on a phone, as the flows start from an empty app.

## Try by hand

Maestro presses keys in place of touching the keyboard, so after a change to typing, try these with the keyboard on the screen:

- **Typing as fast as you can,** with Return after each word, and Backspace right after Return.
- **Swiping over the keys,** and corrections, taken with a space and from the suggestions.
- **Holding a word,** then copying, and pasting several lines, from the menu and from the keyboard.
