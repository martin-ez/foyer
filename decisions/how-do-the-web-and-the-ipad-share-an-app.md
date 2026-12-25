# How do the web and the iPad share an app?
Decided in #1050

**Applies when:** building a screen, or choosing how something works on the iPad.

**Answer:** the iPad has an app of its own, with native screens, and they're the same ones the web app shows, from the same code. Only what draws, moves, measures, or takes touches and typing has a version of its own for the iPad. `apps/client/AGENTS.md` says how to write one.

**Why:** typing and scrolling on the iPad stay iPadOS's own, and no screen is written twice.

**Rejected:** the web app's screens in a web view inside the iPad app: typing and scrolling would be Safari's.
