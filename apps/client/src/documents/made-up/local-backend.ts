/** Whether a page at `hostname` comes from a local backend, which serves the web app on the same
 *  computer, as it is while Foyer is built and checked. A deployed one never does. */
export function isLocalBackend(hostname: string): boolean {
  return ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
}
