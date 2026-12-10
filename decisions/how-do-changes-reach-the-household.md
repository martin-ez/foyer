# How do changes reach the household, and how is a branch previewed?
Decided in #11, #12 and #55

**Applies when:** deploying, previewing a branch, adding an environment, changing how the backend or the web app is built or served, or choosing which backend an app build calls.

**Answer:**
- **Three environments:** the local backend, the household's Worker, and one preview of a branch.
- **One Worker serves the web app and the backend,** at one address, with one deploy. The web app's files are its static assets, served without running the Worker.
- **Deploys:** Cloudflare's Workers Builds deploys the household's Worker on every push to `main`, without waiting for CI, with a token Cloudflare manages, so GitHub holds no Cloudflare secret. Its build settings live in the Worker's settings in the Cloudflare dashboard, and run the server's `deploy` script. Workers Builds' own preview builds are off.
- **The preview:** one at a time, at a fixed address, `preview-foyer.<subdomain>.workers.dev`. The server's `preview` script deletes it and recreates it from the current checkout, so it starts empty. It has its own Durable Objects, and takes the allowlist and the Google client from the previews' base configuration. Its address goes on the branch's pull request.
- **Which backend an app calls:** the web app calls the address it is served from, the backend's own. The iPad app calls the one `EXPO_PUBLIC_BACKEND_URL` names at build time, or the local backend when it is unset. Locally, the backend forwards the web app's pages to Expo's development server, so they share one address there too.

**Why:**
- Workers Builds needs no Cloudflare token in GitHub, and the owner prefers deploys that do not wait for CI, managed in Cloudflare's dashboard.
- Google accepts sign-in only at addresses registered in advance, so there is one preview, at one fixed address.
- Branches may store data differently, so a preview starts empty instead of reading another branch's data.
- The web app's session is a cookie, which works only when the web app and the backend share an address.
- Static assets are free and do not count against the free plan's daily requests.

**Rejected:**
- Two Workers, for the web app and the backend: calls across sites need cross-origin rules, and browsers such as Safari block the sign-in cookie there.
- Deploying from GitHub Actions with Wrangler: a Cloudflare token in the repository's secrets, and deploys that wait for CI.
- Workers Builds' preview builds, or a preview for each pull request: each branch gets its own address, where Google sign-in cannot work.
- A preview deployed from a pull request's label: two labelled pull requests overwrite each other.
- A development environment deployed on every merge: one more Worker, with its own secrets, to keep.
- Releases started by hand: the household gets each change as soon as it merges.
