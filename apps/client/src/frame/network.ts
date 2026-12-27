import { addNetworkStateListener } from "expo-network";

type Changed = (isOnline: boolean) => void;

const followers = new Set<Changed>();

let wasOnline = true;

addNetworkStateListener(({ isConnected: isOnline = true }) => {
  if (isOnline === wasOnline) return;
  wasOnline = isOnline;
  for (const changed of [...followers]) changed(isOnline);
});

/** Whether the device is on any network, as far as it has said. */
export function isOnNetwork(): boolean {
  return wasOnline;
}

/** Calls `changed` as the device loses its last network or is back on one, until what it gives is
 *  called. */
export function followNetwork(changed: Changed): () => void {
  followers.add(changed);
  return () => followers.delete(changed);
}
