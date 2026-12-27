# How do programs connect to Foyer?
Decided in #1059, #1061, #1063 and #1497

**Applies when:** letting an AI agent, a script or another app act as someone, changing what connections can do or use, or changing Connected apps in Settings. What the command line does once it's connected is in `how-does-the-command-line-work.md`.

**Answer:**
- **A program connects as a member** and can do what they can, in every space they see, but for what this record and `how-does-the-command-line-work.md` leave to a person. The household works that out from the connection, never from what the program sends. Only that member sees it, under Connected apps.
- **It connects in one of three ways:**
  - **With a code,** as in RFC 8628: the program shows one, such as `KTRW-PLXN`, and a member approves it at `/connect`, signed in with Google. It works once, for 10 minutes.
  - **With a key made in Settings,** shown once, for what can do neither of the others, such as an agent in the cloud or an AI app that Foyer doesn't know. Settings offers it beside the address for AI apps.
  - **By signing in by itself,** as OAuth 2.1 with PKCE, for AI apps on the web, on a phone or on a computer. Only apps described on the one site Foyer trusts, `trustedPublisher` in the backend, can, and `/connect` says who is asking and where the answer goes. The app's key works for an hour, and a second one, which changes at each use, gets the next. If an old copy of that one is used a minute or more after it changed, the connection is removed for good.
- **The key** starts with `foyer_`, and goes with each call as `Authorization: Bearer`. Only its hash is kept.
- **It stops working** when its member removes the connection or the program signs out, after 90 days without use, at once when their email leaves the allowlist, and at a restore.
- **It can't make, list or bring back connections, remove any but its own,** or touch the Shortcut's key: those calls take only a member's session.
- **Removing a connection can be undone,** except one removed because of a copied key. It's kept for 30 days, so that what the program did can still be taken back.
- **All connections together get a share of each day,** by UTC: 5,000 requests, 20,000 rows written and 1 million rows read, first guesses kept in `connectionsShare`. Past any of them, their calls are refused until the day ends, and people's aren't.
- **"Today" is the member's own,** in the time zone of the device that approved the connection or made its key.

**Why:**
- An agent that acts as its member needs no permissions of its own, and sees and changes exactly what they could.
- Someone may get a code by mistake or by a trick, so the page says what connecting allows, and to go on only if they started it.
- An AI app on the web or a phone can't run a command or show a code. Its keys change, so a copy is found out or soon stops working.
- Any site can publish a document that gives its app a familiar name, and most people don't know which site to expect, so Foyer only takes the one it knows.
- The free plan's daily limits stop Foyer for everyone, and a script in a loop could use them up in minutes.

**Rejected:**
- Connections that only read, or only reach some spaces: more to choose and explain, for a household of a few people.
- Letting apps register themselves, or any app that publishes a document: anyone could ask, under any name.
- Cloudflare's OAuth library: it keeps its keys outside the household, where removing a connection takes up to a minute to work, and the free plan allows 1,000 writes a day.
