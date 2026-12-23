import type { Member } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { createContext, type ReactNode, use, useSyncExternalStore } from "react";
import type { Sync, SyncState } from "./sync/sync";

/** The household as the person signed in on this device has it. */
export type SignedIn = {
  member: Member;
  sync: Sync;
  /** Signs them out here at once, and forgets everything this device keeps of theirs. */
  signOut: () => Promise<void>;
};

const HouseholdContext = createContext<SignedIn | null>(null);

/** Gives the views in it the household of whoever is signed in. */
export function HouseholdProvider({
  household,
  children,
}: {
  household: SignedIn;
  children: ReactNode;
}) {
  return <HouseholdContext value={household}>{children}</HouseholdContext>;
}

/** The household of whoever is signed in. */
export function useHousehold(): SignedIn {
  const household = use(HouseholdContext);
  if (!household) throw new Error("Nobody is signed in here.");
  return household;
}

/** One part of what sync holds, which `pick` takes from it, following only that part. `pick` gives
 *  the same value for as long as it doesn't change. */
export function useSynced<Part>(pick: (state: SyncState) => Part): Part {
  const { sync } = useHousehold();
  const now = () => pick(sync.state);
  return useSyncExternalStore((changed) => sync.subscribe(changed), now);
}
