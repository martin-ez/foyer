# How do people sign in, and how long do they stay signed in?
Decided in #8, #12, #25, #89, #291, #401, #748, #1034 and #1051

**Applies when:** signing people in or out, checking who makes a call or opens the sync connection, storing anything about sessions, or asking Google for anything about a person.

**Answer:**
- **Everyone signs in with Google, through the Worker,** the same way on the iPad and the web.
  - The app opens the Worker's `/auth/google`, which sends the person to Google, asking only for their name and email. Google returns to `/auth/google/callback`, where the Worker checks that the email is verified and on the allowlist, finds the member by their Google account or creates them (`what-is-a-household-and-who-can-join-it.md`), and starts a session.
  - **Web:** the Worker sets the session's cookie and returns to the app, on the page `/auth/google?return=` names, such as the new app's `/new`, or else its first page. It only ever returns to a page of its own site.
  - **iPad:** the app opens `/auth/google?app=ipad` in the system's sign-in sheet (`expo-web-browser`). The Worker returns to `foyer://signed-in` with a one-time code, valid for a minute, which the app exchanges for its session token.
  - **Refused:** someone not on the allowlist returns to the app with an error, and the app says that account is not part of this household.
  - Calendar access is asked for separately, of the same Google account, when a member connects Google Calendar, through the same callback (`where-do-calendar-events-live.md`).
- **Sessions are stored in the household and checked on every request.**
  - **Web:** an HttpOnly cookie, first-party because one Worker serves the web app and the backend, locally too. The app keeps the member's id and name in the browser's IndexedDB, never the cookie.
  - **iPad:** a bearer token in the Keychain (`expo-secure-store`), with the member's id and name beside it.
  - Both go with every Connect call and when the sync connection opens.
  - The `sessions` table holds `id` (a UUID version 7), `token_hash` (a SHA-256 hash of the token, which is 32 random bytes; the token itself is never stored), `member_id`, `created_at`, and `last_used_at` (updated at most once a day).
  - A session ends when the person signs out, after 90 days unused, or when their email leaves the allowlist, which every request checks, so it takes effect at once.
  - Sessions never leave the server.
- **Calls,** in `foyer.session.v1.SessionService`:
  - `FinishSignIn {code}` returns `{token, member}`, for the iPad's one-time code.
  - `GetSession {}` returns `{member}` for the signed-in person, or an unauthenticated error. The app calls it on start, once it has opened as the member it keeps, if any.
  - `SignOut {}` ends the current session.
  - `member` is `foyer.member.v1.Member {id, name}`.
- **At the switch to the new app,** its store takes over everyone's sign-ins, in `sign_ins` (`member_id`, `email`, `google_subject`), and sessions, in a `sessions` table like today's, so everyone stays signed in. Neither is ever sent to a device. Today's store keeps its own for going back: a session started since the switch is only in the new store, so it ends then, and one signed out since ends in both.
- **When a session ends,** found by `GetSession` or by the household closing the sync connection, the app signs out. What each device keeps then, and how it opens offline, is in `what-do-devices-keep-offline.md`.
- **Locally, people can sign in without Google.** When `apps/server/.dev.vars` sets `DEV_SIGN_IN=1`, `/auth/dev?email=…` signs in as an email on the allowlist. The Worker allows it only on `localhost`, and deployments never turn it on. A real iPad, which cannot reach `localhost`, signs in to the local backend with a one-time code that sign-in without Google gives the Mac for it, which `pnpm sign-in-ipad` shows as a QR code; the iPad's development build opens it as `foyer://dev/sign-in?code=…`, which release builds ignore.
  - **A household for each web check:** `/auth/dev?email=…&household=<name>` signs in to the household of that name, which it makes if it's new, instead of the one household, `household`. The name is letters, digits and hyphens; anything else is refused. The web checks pass their check's id, so each starts in an empty household of its own, and a check that needs two people signs both in to the same one.
  - The Worker then sets a cookie naming the household, `foyer_household`, beside the session's, and sends the session's calls and sync connection to that household. Signing in to the one household removes the cookie. The other `/auth/dev/…` routes, such as `remove-from-allowlist` and `take-offline`, take `household` too, or else read the cookie.
  - The Worker reads `household` and the cookie only while `DEV_SIGN_IN=1`, and on `localhost`, so deployed backends keep one household and ignore both. The iPad app, and so the iPad's flows and `pnpm sign-in-ipad`, keep the one household.

**Why:**
- One flow for both platforms, and no Google SDK in the app.
- Google's answer reaches the Worker directly, so nothing in the app can forge it, and the Worker needs no library to check Google's signature.
- Connecting Google Calendar reuses the flow, which the Worker needs for itself anyway.
- A stored session can end on its own, so one device can be signed out, and a copied token stops working once it is.
- Agents and automated checks cannot sign in to Google.
- Web checks that share one household see what the others made, in whatever order they ran: shared spaces, every member and their Google calendars. A household for each check lets a check expect only what it made, and check states such as an empty household or a space made while another member watches.

**Rejected:**
- Google's sign-in SDK on the iPad and Google's button on the web, returning a token the Worker checks with a library such as `jose`: two flows, a third-party native module, and Google Calendar still needing the Worker's flow.
- Signed tokens checked without storing them: no lookup, but no signing out one device, and a copied token works until it expires.
- No local sign-in: every check of a signed-in view would need the owner to sign in by hand.
- One household for every web check, each working around what the others add: most failures of a full run came from it, and some checks couldn't be written.
