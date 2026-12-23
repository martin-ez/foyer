import type { Member } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { createContext, type ReactNode, use, useEffect, useRef } from "react";
import type { HouseholdSync, SyncState } from "../sync/household-sync";
import { useHouseholdSync } from "../sync/use-household-sync";
import { foundFrozen } from "./frozen";
import { useHoldsReload } from "./reload-holds";
import { setTestHooks } from "./test-hooks";

/** The signed-in member, what this device knows of their household, and ways to change it. */
export type Household = {
  member: Member;
  state: SyncState;
  sync: HouseholdSync;
  signOut: () => void;
};

const HouseholdContext = createContext<Household | null>(null);

/** Keeps this device in sync with the household while it's shown, for every view inside it to read
 *  with `useHousehold`. Calls `onSignedOut` when the household says the session has ended, and
 *  `onAnotherMember` when it says the device's session is now another member's. */
export function HouseholdProvider({
  member,
  onSignOut,
  onSignedOut,
  onAnotherMember,
  children,
}: {
  member: Member;
  onSignOut: () => void;
  onSignedOut: () => void;
  onAnotherMember: () => void;
  children: ReactNode;
}) {
  const { state, sync } = useHouseholdSync(member.id, onSignedOut, onAnotherMember);
  const { whyFrozen } = state;
  useHoldsReload(state.unsaved > 0 && whyFrozen === null);
  useEffect(() => {
    if (whyFrozen !== null) foundFrozen();
  }, [whyFrozen]);
  const latest = useRef(state);
  latest.current = state;
  useEffect(() => {
    if (!__DEV__) return;
    return setTestHooks({
      sync: () => ({ status: latest.current.status, unsaved: latest.current.unsaved }),
    });
  }, []);
  return (
    <HouseholdContext value={{ member, state, sync, signOut: onSignOut }}>
      {children}
    </HouseholdContext>
  );
}

/** The household of the `HouseholdProvider` around the calling component. */
export function useHousehold(): Household {
  const household = use(HouseholdContext);
  if (!household) throw new Error("useHousehold needs a HouseholdProvider around it.");
  return household;
}
