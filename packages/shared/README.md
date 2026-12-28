# The shared package

What the app, the backend and the command line have to agree on.

## The contracts

`proto/` holds every message that's sent or stored, as Protocol Buffers ([why](../../decisions/how-do-the-apps-and-the-backend-talk.md)):

| Package | What it's for |
| --- | --- |
| `foyer.documents.v1` | What's in a household, the changes to it, sync, and what the app asks the backend for |
| `foyer.api.v1` | What programs can ask for and do |
| `foyer.capture.v1` | The iOS Shortcut |
| `foyer.member.v1`, `foyer.session.v1`, `foyer.search.v1`, `foyer.status.v1` | Who someone is, signing in, searching, and whether the backend is up |

**An app can be a week older than the backend, so a contract is only ever added to.** Reserve the number and name of a field you remove, and never remove a call. CI checks every pull request against `main`, as does `pnpm --filter @foyer/shared check-breaking`.

**A day's solved puzzle has a field for each game,** in `PuzzleSolved`, with its finished board. Yarn's are its squares and slides, `HandMeDownsSolved` says which letter each word handed down, and `BlanketSolved` where each cloth lies and where the long one was cut. A new game adds its message and its field there, and says in `src/puzzle-games.ts` what makes a board refused ([why](../../decisions/how-does-the-daily-puzzle-work.md)).

The TypeScript in `src/gen/` is generated, and git ignores it. Installing, checking, testing and starting anything write it when it's out of date. Run `pnpm generate` after changing a `.proto` file while the servers run.

## The rules

The rest of `src/` is the rules that must give the same answer everywhere: how what someone does becomes changes, what's on a day, how repeats move on, what the Budget adds up to, how long a habit was kept up, which puzzle a day has, when it's solved and how the games solved in a day join, and how search ranks. But for `newId()`, which makes every id ([why](../../decisions/what-does-an-id-look-like.md)), they're plain functions of what they're given, with no clock, storage or platform of their own. So the app can work something out offline, and the backend agrees.

**A day's puzzle never changes.** To make puzzles another way, start it from a day at least two weeks after its release, and keep the old way for the days before ([why](../../decisions/how-does-the-daily-puzzle-work.md)). The same goes for the words of Hand-me-downs, in [`src/words/`](src/words/README.md). `test/puzzle-days.test.ts`, `test/hand-me-downs-days.test.ts` and `test/blanket-days.test.ts` hold the puzzles of a set of days, and fail if any changes.
