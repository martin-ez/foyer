# How do changes reach the household, and how is a branch previewed?
Decided in #11, #55, #747, #1035 and #1481

**Applies when:** deploying, previewing a branch, adding an environment, or changing how the backend or the web app is built or served. The steps are in `SETUP.md` and `apps/server/README.md`.

**Answer:**
- **Three environments:** the local backend, the household's Worker, and one preview of a branch.
- **One Worker serves the web app and the backend,** at one address, with one deploy.
- **Every push to `main` deploys the household's Worker,** through Cloudflare's Workers Builds, without waiting for CI.
- **A deploy reaches the web app in the background.** Each open uses the version the device keeps, at once, while the browser looks for a new one. That takes over once all its files are there, and an app left open reloads into it the next time it's out of sight, unless someone is typing or a photo they added is still being prepared.
- **One preview at a time, at a fixed address.** Each one replaces the last. It starts empty, or with a copy of the household's data (`how-is-the-households-data-backed-up.md`), and lets in only the household's members. It's started with the `preview` label on a pull request, or `preview: copy`, never for a fork, or from a computer that's signed in to Cloudflare.

**Why:**
- Workers Builds needs no Cloudflare token kept anywhere else. As it doesn't wait for CI, each change starts deploying as soon as it merges.
- The web app's session is a cookie, which works only when the web app and the backend share an address.
- An open that waits on the network for a newer version takes seconds on a phone's signal. A deploy that comes one open later costs little, since the backend already serves apps a version behind.
- A phone suspends an app from its home screen rather than closing it, so its next open can be days after a deploy. Reloading while nobody looks brings it sooner without interrupting anyone.
- Google accepts sign-in only at addresses registered in advance, so there's one preview, at one address. Branches may store data differently, so each preview starts afresh.
- Agents in cloud sessions can't deploy a preview themselves. That's worth keeping a Cloudflare token in GitHub, which could also change the household's Worker, and which only the repository's own branches can use.

**Rejected:**
- Two Workers, for the web app and the backend: browsers such as Safari block the sign-in cookie across sites.
- Deploying from GitHub Actions, or releases started by hand: the household gets each change as soon as it merges.
- A preview for each pull request, or Workers Builds' own previews: each gets an address where Google sign-in can't work.
- Previews only from a computer that's signed in to Cloudflare: agents in cloud sessions couldn't show their work.
- A Cloudflare token as a plain variable in the cloud environment: any command in a session could read it.
- A development environment deployed on every merge: one more Worker, with its own secrets, to keep.
- Asking to reload into a new version, or reloading as soon as it's there: someone would have to act on every deploy, or be interrupted mid-capture.
- Asking the network first, then falling back to the kept version: every open on a weak signal waits for it.
- Workbox: by default it leaves out files over 2 MB, such as the app's main script, and a new version deletes the files that a page still open on the version before needs.
