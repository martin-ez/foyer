/** The address of the backend a run of the checks starts for itself: at `port`, or at
 *  `CHECKS_BACKEND_PORT` when it's set, so that two checkouts can run the same checks at once. */
export function checksBackendAt(port: number): string {
  return `http://localhost:${process.env.CHECKS_BACKEND_PORT || port}`;
}
