/** Calls `changed` as the device loses its last network or is back on one, until what it gives is
 *  called. */
export function followNetwork(changed: (isOnline: boolean) => void): () => void {
  const online = () => changed(true);
  const offline = () => changed(false);
  window.addEventListener("online", online);
  window.addEventListener("offline", offline);
  return () => {
    window.removeEventListener("online", online);
    window.removeEventListener("offline", offline);
  };
}
