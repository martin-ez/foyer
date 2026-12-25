# How do people sign in, and how long do they stay signed in?
Decided in #8, #12, #25, #89, #291, #401, #748, #1034, #1051, #1053, #1059, #1061, #1063 and #1246

**Applies when:** signing people in or out, letting a program act as someone, checking who makes a call or opens the sync connection, storing anything about sessions or connections, or asking Google for anything about a person.

**Answer:**
- **Everyone signs in with Google, through the Worker,** the same way on the iPad and the web.
  - The app opens the Worker's `/auth/google`, which sends the person to Google, asking only for their name and email. Google returns to `/auth/google/callback`, where the Worker checks that the email is verified and on the allowlist, finds the member by their Google account or creates them (`what-is-a-household-and-who-can-join-it.md`), and starts a session.
  - **Web:** the Worker sets the session's cookie and returns to the app, on the page `/auth/google?return=` names, or else its first page. It only ever returns to a page of its own site.
  - **iPad:** the app opens `/auth/google?app=ipad` in the system's sign-in sheet (`expo-web-browser`). The Worker returns to `foyer://signed-in` with a one-time code, valid for a minute, which the app exchanges for its session token.
  - **Refused:** someone not on the allowlist returns to the app with an error, and the app says that account is not part of this household.
  - Calendar access is asked for separately, of the same Google account, when a member connects Google Calendar, through the same callback (`how-does-foyer-keep-google-calendar-in-step.md`).
- **Sessions are stored in the household and checked on every request.**
  - **Web:** an HttpOnly cookie, first-party because one Worker serves the web app and the backend, locally too. The app keeps the member's id and name in the browser's local storage, never the cookie.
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
- **Who can sign in as whom** is in the household too, in `sign_ins` (`member_id`, `email`, `google_subject`), and never sent to a device. The household that switched from the paper app brought its sign-ins and sessions with it, so everyone stayed signed in.
- **When a session ends,** found by `GetSession` or by the household closing the sync connection, the app signs out. What each device keeps then, and how it opens offline, is in `what-do-devices-keep-offline.md`.
- **A program, such as an AI agent or a script, connects as a member** and can do everything they can, in every space they see. The household works that out from the connection, never from what the program sends. Settings calls connections "Connected apps", and only their member sees them.
  - **With a code,** as in RFC 8628: the program asks for one and shows it, such as `KTRW-PLXN`. A member opens `/connect`, signs in with Google if they aren't signed in, checks the code and the name of the computer asking, and connects it or not. When the program opens the page itself, the code is in the address already, and on another device they type it. A code works once, for 10 minutes, and 20 at most can wait at once.
  - **With a key made in Settings,** shown once, for an agent that can't show anyone a code, such as one in the cloud.
  - **By signing in by itself,** as OAuth 2.1 with PKCE, for Claude on the web, on a phone and in Claude Code, which find how at the addresses OAuth gives for it once `/mcp` answers that they need a key (`how-does-the-command-line-work.md`). Claude opens `/connect` with what it asks for, and the page says who is asking, which site says so, and where the answer goes: to that site, or to the member's own computer.
    - **An app is known by the document its site publishes about it,** which the Worker reads each time. Only apps that claude.ai describes can connect this way, and the answer goes only to the addresses in that document.
    - **A yes gives Claude a code** that works once, for a minute, and only for the app and the secret it started with. Claude exchanges it at `/auth/token` for two keys.
    - **The first key works for an hour,** and the second, `foyer_refresh_` and 32 random bytes, only gets the next two, for 90 days. Each use of it gives new ones. It still works after that when the answer was lost, and for a minute once the new ones are in use. Used later than that, someone else may have a copy, so the connection is removed, and can't be brought back.
  - **The key** is `foyer_` and 32 random bytes, and goes with every call as `Authorization: Bearer`, so a cloud environment can add it without the agent seeing it. Only its SHA-256 hash is kept.
  - **It stops working** when its member removes the connection, after 90 days without use, at once when their email leaves the allowlist, and at a restore, which ends every connection.
  - **It can't** make, list, remove or bring back connections, or touch the Shortcut's key: those calls take only a member's session.
  - **Removing a connection** happens at once, and can be undone. Its row stays for 30 days, marked as removed, so that what it did can still be taken back (`how-does-the-command-line-work.md`).
  - **Its days** are those of the time zone of the browser that approved it, so "today" is the member's own on a server elsewhere.
  - **All connections together get a share of each day,** by UTC: 5,000 requests, 20,000 rows written and 1 million rows read. Past any of them, calls are refused until the day ends, and people's own aren't. They're first guesses, kept together in `connectionsShare`, in `apps/server/src/connections.ts`.
  - **Five tables,** never sent to a device:
    - `connections` (`id`, `member_id`, `name`, `client_id` of an app that signed in by itself, `time_zone`, `created_at`, `last_used_at` to within a minute, `removed_at`).
    - `connection_keys` (`key_hash`, `connection_id`, `kind`: one that lasts, one for an hour or one that gets the next, `expires_at`, `given_for`, the hash of the key it was given for until it's used, and `spent_at`).
    - `connection_requests`, for the codes that wait for a yes (`code`, `name`, `key_hash`, `expires_at`, `declined`).
    - `connection_codes`, for a yes that waits for its app (`code_hash`, `member_id`, `client_id`, `name`, `redirect_uri`, `code_challenge`, `time_zone`, `expires_at`).
    - `connection_usage`, with what they used today.
- **Locally, people can sign in without Google.** When `apps/server/.dev.vars` sets `DEV_SIGN_IN=1`, `/auth/dev?email=…` signs in as an email on the allowlist. The Worker allows it only on `localhost`, and deployments never turn it on. The iPad app's development builds offer it on the simulator, which reaches the Mac's `localhost`; a real iPad doesn't.
  - **A household for each web check:** `/auth/dev?email=…&household=<name>` signs in to the household of that name, which it makes if it's new, instead of the one household, `household`. The name is letters, digits and hyphens; anything else is refused. The web checks pass their check's id, so each starts in an empty household of its own, and a check that needs two people signs both in to the same one.
  - The Worker then sets a cookie naming the household, `foyer_household`, beside the session's, and sends the session's calls and sync connection to that household. Signing in to the one household removes the cookie. The other `/auth/dev/…` routes, such as `remove-from-allowlist` and `take-offline`, take `household` too, or else read the cookie.
  - The Worker reads `household` and the cookie only while `DEV_SIGN_IN=1`, and on `localhost`, so deployed backends keep one household and ignore both. The iPad app, and so the iPad's flows, keep the one household.

**Why:**
- One flow for both platforms, and no Google SDK in the app.
- Google's answer reaches the Worker directly, so nothing in the app can forge it, and the Worker needs no library to check Google's signature.
- Connecting Google Calendar reuses the flow, which the Worker needs for itself anyway.
- A stored session can end on its own, so one device can be signed out, and a copied token stops working once it is.
- Agents and automated checks cannot sign in to Google.
- An agent that acts as its member needs no permissions of its own, and sees and changes exactly what they could (#1059). Someone who gets a code by mistake or by a trick is why the page says what connecting allows, and to go on only if they started it themselves.
- Claude on the web and on a phone can't run a command or show a code, and signs in only this way (#1063). Its keys change at each use, so a copy of one is found out or soon stops working.
- Any site can publish a document that says its app is called Claude. A page that names a site doesn't help someone who doesn't know which one to expect, so Foyer only takes the one it knows.
- The free plan's daily limits stop Foyer for everyone, and a script in a loop could use them up in minutes.
- Web checks that share one household see what the others made, in whatever order they ran: shared spaces, every member and their Google calendars. A household for each check lets a check expect only what it made, and check states such as an empty household or a space made while another member watches.

**Rejected:**
- Google's sign-in SDK on the iPad and Google's button on the web, returning a token the Worker checks with a library such as `jose`: two flows, a third-party native module, and Google Calendar still needing the Worker's flow.
- Signed tokens checked without storing them: no lookup, but no signing out one device, and a copied token works until it expires.
- Cloudflare's OAuth library for Claude's sign-in: it keeps its keys in Workers KV, outside the household, where removing a connection takes up to a minute to work and the free plan allows 1,000 writes a day.
- Letting apps register themselves, or any app that publishes a document: anyone could ask, under any name.
- Connections that only read, or only reach some spaces: more to choose and to explain, for a household of a few people (#1059).
- No local sign-in: every check of a signed-in view would need the owner to sign in by hand.
- One household for every web check, each working around what the others add: most failures of a full run came from it, and some checks couldn't be written.
