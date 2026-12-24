# What is a household, and who can join it?
Decided in #54, #155, #876, #1032 and #1053

**Applies when:** addressing the household's storage, adding an environment, deciding who may sign in, or storing or showing anything about the people in a household.

**Answer:**
- **One household per deployment.** The local backend, the household's Worker and the preview each hold exactly one: one Durable Object, always named `household`, but for the paper app's store, which waits to be removed. Anyone else deploys their own copy.
- **Who can join is an allowlist in a secret, `HOUSEHOLD_MEMBERS`: a JSON list of email addresses.**
  - It is set on the household's Worker, in the previews' base configuration, and locally in `apps/server/.dev.vars`, never in the repository.
  - Changes take effect at once, with no deploy. A missing or malformed list lets nobody in.
  - Removing an email stops that person signing in and ends their sessions (`how-do-people-sign-in.md`). Their member record and everything they made stay. Foyer's access to their Google account ends, and the Foyer calendar in it stays as it was (`how-does-the-new-app-keep-google-calendar-in-step.md`).
- **A member is a person who has signed in at least once,** created at first sign-in, not from the allowlist. Members are in the household's SQLite storage:
  - `id`: Foyer's own id for the person, by which everything else refers to them.
  - `name`: their first name from Google.
  - `colour`: the one their ticks and carets are in, the first that the fewest others have.
  - `email`: the Google address they signed in with, which must be on the allowlist.
  - `google_subject`: Google's stable account id, so a member stays the same person if their address changes.
- **Every member sees every member's id, name and colour.** Emails and Google account ids never leave the server.

**Why:**
- Foyer is built for one household, and anyone else deploys their own copy, so nothing needs a sign-up flow or a directory from emails to households.
- A household's members rarely change, so a secret the owner edits needs no screens to manage members and no admin role.
- Addresses can change, and kids' accounts (#45) may have no Google account, so members are referred to by Foyer's own id.

**Rejected:**
- Many households in one deployment: a sign-up flow and a directory from emails to households.
- An allowlist stored in the household and managed in the app: screens to manage members, and an admin role.
- Referring to members by their email.
