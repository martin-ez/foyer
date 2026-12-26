# How do people sign in, and how long do they stay signed in?
Decided in #12 and #401

**Applies when:** signing people in or out, checking who makes a call or opens the sync connection, storing anything about sessions, or asking Google for anything about a person. Programs are in `how-do-programs-connect-to-foyer.md`.

**Answer:**
- **Everyone signs in with Google, through the Worker,** the same way on the iPad and the web. The app opens `/auth/google`, which asks Google only for the person's name and email. Google answers the Worker, which checks that the email is verified and on the allowlist, finds the member or makes them (`what-is-a-household-and-who-can-join-it.md`), and starts a session. Someone who isn't on the allowlist is told that their account isn't part of this household.
  - **On the web,** the session is an HttpOnly cookie, and the Worker only ever returns to a page of its own site.
  - **On the iPad,** the app signs in through the system's sign-in sheet and gets a code that works once, for a minute, which it exchanges for a token kept in the Keychain.
- **Google Calendar is asked for separately,** when a member connects it (`how-does-foyer-keep-google-calendar-in-step.md`).
- **Sessions are stored in the household and checked on every request.** Only a hash of each token is kept, and sessions never leave the server.
- **A session ends** when its person signs out, after 90 days without use, or at once when their email leaves the allowlist. The app then signs out. What each device keeps is in `what-do-devices-keep-offline.md`.
- **Locally, people can sign in without Google,** as an email on the allowlist, at `/auth/dev?email=…`. The Worker allows it only at a local address and with `DEV_SIGN_IN=1`, which deployments never set. Adding `&household=<name>` signs in to a household of its own, as each web check does (`apps/server/README.md`).

**Why:**
- One flow for both apps, with no Google SDK in either. Google's answer reaches the Worker directly, so nothing in the app can forge it.
- A stored session can end on its own, so one device can be signed out, and a copied token stops working once it is.
- Agents and automated checks can't sign in to Google. Checks that share a household fail on what the others made.

**Rejected:**
- Google's sign-in SDK on the iPad and its button on the web: two flows and a third-party native module, and Google Calendar would still need the Worker's flow.
- Signed tokens checked without storing them: a copied one works until it expires, and one device can't be signed out.
- No local sign-in: someone would have to sign in with Google by hand for every check.
