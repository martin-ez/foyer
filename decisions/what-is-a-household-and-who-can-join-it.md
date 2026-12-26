# What is a household, and who can join it?
Decided in #54, #1407 and #1412

**Applies when:** addressing the household's storage, adding an environment, deciding who may sign in, or storing or showing anything about the people in a household.

**Answer:**
- **One household per deployment,** in one Durable Object always named `household`. Only a local backend can have more, for checks (`how-do-people-sign-in.md`). Each household deploys its own, as `SETUP.md` says.
- **Who can join is an allowlist in a secret, `HOUSEHOLD_MEMBERS`,** a JSON list of email addresses, never in the repository. A change takes effect at once, with no deploy, and a missing, malformed or empty list lets nobody in. That ends nobody's sessions or connected programs, since it's a mistake: until the list is right, devices go on as if they were offline, and programs and the Shortcut are told that Foyer can't be reached, not that their key doesn't work.
- **Taking an email off** stops that person signing in and ends their sessions and connected programs. They stay a member, and everything they made stays. Foyer's access to their Google account ends, and the Foyer calendar in it stays as it was.
- **A member is a person who has signed in at least once.** Everything refers to them by Foyer's own `id`. They're found by Google's stable account id, so they stay the same person if their address changes.
- **Every member sees every member's id, first name and colour,** the one their ticks and carets are in. No device is ever sent an email or a Google account id.

**Why:**
- Foyer is built for one household, so nothing needs a sign-up flow or a directory from emails to households.
- A household's members rarely change, so a list kept in a secret is enough, with no screens to manage members and no admin role.
- Addresses can change, and children (#45) may have no Google account.

**Rejected:**
- Many households in one deployment.
- An allowlist stored in the household and managed in the app.
- Referring to members by their email.
