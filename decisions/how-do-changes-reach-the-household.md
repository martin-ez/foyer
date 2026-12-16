# How do changes reach the household, and how is a branch previewed?
Decided in #11, #12, #55 and #747

**Applies when:** deploying, previewing a branch, adding an environment, changing how the backend or the web app is built or served, or choosing which backend an app build calls.

**Answer:**
- **Three environments:** the local backend, the household's Worker, and one preview of a branch.
- **One Worker serves the web app and the backend,** at one address, with one deploy. The web app's files are its static assets, served without running the Worker.
- **Deploys:** Cloudflare's Workers Builds deploys the household's Worker on every push to `main`, without waiting for CI, with a token Cloudflare manages, so GitHub holds no Cloudflare secret. Its build settings live in the Worker's settings in the Cloudflare dashboard, and run the server's `deploy` script. Workers Builds' own preview builds are off.
- **How a deploy reaches the web app:** stale-while-revalidate. Each open uses the version the device keeps (`what-do-devices-keep-offline.md`), at once. Meanwhile, at each open and each time the app comes back into sight, the browser looks for a new deploy in the background. A new version downloads only the files that changed and takes over once it has them all. An app left open then reloads into it the next time it's out of sight, unless a sheet or a layer is open, someone is typing, or changes are still unsaved; otherwise the next open uses it. Until then, the page keeps opening its views from the version before's kept files. A browser that keeps no files gets the latest deploy at each open.
- **The preview:** one at a time, at a fixed address, `preview-foyer.<subdomain>.workers.dev`. The server's `preview` script deletes it and recreates it from the current checkout, so it starts empty. It has its own Durable Objects, and takes the allowlist and the Google client from the previews' base configuration. Its address goes on the branch's pull request.
- **Which backend an app calls:** the web app calls the address it is served from, the backend's own. The iPad app calls the one `EXPO_PUBLIC_BACKEND_URL` names at build time, or the local backend when it is unset. Locally, the backend forwards the web app's pages to Expo's development server, so they share one address there too.

**Why:**
- Workers Builds needs no Cloudflare token in GitHub, and the owner prefers deploys that do not wait for CI, managed in Cloudflare's dashboard.
- Google accepts sign-in only at addresses registered in advance, so there is one preview, at one fixed address.
- Branches may store data differently, so a preview starts empty instead of reading another branch's data.
- The web app's session is a cookie, which works only when the web app and the backend share an address.
- Static assets are free and do not count against the free plan's daily requests.
- An open that waits on the network to learn whether there's a newer version takes seconds on a phone's signal, and quick capture is needed most away from Wi-Fi (#747). A deploy reaching a device one open later costs little: the backend already serves apps a version behind, such as the iPad's.
- A phone keeps an app from its home screen suspended rather than closing it, so its next open can be days after a deploy. Reloading while nobody looks at it brings the deploy sooner without interrupting anyone, and what's open, typed or unsaved holds the reload until it can't be lost (#747).

**Rejected:**
- Two Workers, for the web app and the backend: calls across sites need cross-origin rules, and browsers such as Safari block the sign-in cookie there.
- Deploying from GitHub Actions with Wrangler: a Cloudflare token in the repository's secrets, and deploys that wait for CI.
- Workers Builds' preview builds, or a preview for each pull request: each branch gets its own address, where Google sign-in cannot work.
- A preview deployed from a pull request's label: two labelled pull requests overwrite each other.
- A development environment deployed on every merge: one more Worker, with its own secrets, to keep.
- Releases started by hand: the household gets each change as soon as it merges.
- Reloading into a new version as soon as it's kept: it can interrupt someone mid-capture.
- Asking to reload into a new version: someone would have to act on every deploy.
- Workbox, which Expo's guide suggests: by default it leaves out files over 2 MB, such as `canvaskit.wasm` and the app's main script, and a new version that takes over at once deletes the files a page still open on the version before needs. Keeping both versions would take code of our own anyway.
- Asking the network first and falling back to the kept version after a short wait: every open on weak signal waits for it.
