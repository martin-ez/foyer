# The native module

What React Native can't do on the iPad, written in Swift, behind parts the web has too. `index.ts` says what each of its calls does, and [the app's rules](../../AGENTS.md#the-web-and-the-ipad) where it's used.

## Its parts

Each is a folder of `ios/`. Android has to have the same before the native app can run there:

- **Words** (`Words/`): how wide words are, and where a point or the caret falls among them, laid out exactly as React Native draws them: `widthOfWords`, `widthsOfLines`, `placeInWords` and `caretInWords`.
- **Typing** (`Typing/`): `WritingField`, an unseen field over drawn words, so that the caret, corrections and choosing words are the system's own, and `letRowsTakeTouches`. What's typed right after Return waits until the app has answered, so that none of it is lost.
- **Moves** (`Moves/`): `moveViews`, which keeps its pace however busy the app is, `copyViews` and `CopyView`, which moves a page in parts, and `holdScreen` and `showScreen`.
- **Touches** (`Touches/`): `sendPointers` and `holdTouches`, which make touches pointers, as a browser has them.
- **Photos** (`Photos/`): `pickPhotos` and `makePicture`.

Only an iPad has what's in `iPadOnly/` and `ipad-only.ts`, and Android phones go without it at first:

- **`KeysView`** hears a keyboard of its own, lists the app's shortcuts while ⌘ is held, and gives a `WritingField` its arrows and `listKeys`.
- **`WindowControlsView`** keeps room for the controls of a window that shares the screen.

## Check it

The flows in [`ios-checks/`](../../ios-checks/README.md) check it on the simulator, and `typing.yaml` and `write.yaml` typing above all. `typing.yaml` finds everything by its text or label, so that another device can run it. A keyboard's keys, pasting several lines, and corrections taken with a space or by moving on are tried by hand, as that README says. `test/ipad/` checks the TypeScript around the module.
