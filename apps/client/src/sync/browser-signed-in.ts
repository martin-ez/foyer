import { fromBinary, toBinary } from "@bufbuild/protobuf";
import { type Member, MemberSchema } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { type Space, SpaceSchema } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { inStore, signedInStore } from "./browser-database";
import type { KeptSpaces } from "./household-sync";

const key = "member";

type SignedIn = { member: Uint8Array; spaces: Uint8Array[] };

function memberIn(kept: unknown): Member | null {
  try {
    return fromBinary(MemberSchema, (kept as SignedIn).member);
  } catch {
    return null;
  }
}

function spacesIn(kept: unknown): Space[] {
  try {
    return (kept as SignedIn).spaces.map((space) => fromBinary(SpaceSchema, space));
  } catch {
    return [];
  }
}

function changeSignedIn(change: (kept: unknown) => SignedIn | null | undefined): Promise<void> {
  return inStore(signedInStore, "readwrite", undefined, (store) => {
    const request = store.get(key);
    request.onsuccess = () => {
      const changed = change(request.result);
      if (changed) store.put(changed, key);
      else if (changed === null) store.delete(key);
    };
    return () => undefined;
  });
}

/** The member signed in on this browser, as the backend last said, kept in its IndexedDB to open as
 *  them without waiting for the backend; or null when it keeps none. */
export function readKeptMember(): Promise<Member | null> {
  return inStore(signedInStore, "readonly", null, (store) => {
    const request = store.get(key);
    return () => (request.result === undefined ? null : memberIn(request.result));
  });
}

/** Keeps the member signed in on this browser. Another member takes the place of the one kept
 *  before, whose spaces are forgotten. */
export function keepMember(member: Member): Promise<void> {
  const encoded = toBinary(MemberSchema, member);
  return changeSignedIn((kept) => {
    const same = kept !== undefined && memberIn(kept)?.id === member.id;
    return { member: encoded, spaces: same ? (kept as SignedIn).spaces : [] };
  });
}

/** Forgets the member signed in on this browser, and their spaces. */
export function forgetMember(): Promise<void> {
  return changeSignedIn(() => null);
}

/** The household's spaces this browser keeps for `memberId`, beside them, while they're the member
 *  it keeps: none for anyone else, and none kept once they're forgotten. */
export function keptSpacesOf(memberId: string): KeptSpaces {
  return {
    load: () =>
      inStore(signedInStore, "readonly", [], (store) => {
        const request = store.get(key);
        return () =>
          request.result !== undefined && memberIn(request.result)?.id === memberId
            ? spacesIn(request.result)
            : [];
      }),
    keep: (spaces) => {
      const encoded = spaces.map((space) => toBinary(SpaceSchema, space));
      changeSignedIn((kept) =>
        kept !== undefined && memberIn(kept)?.id === memberId
          ? { member: (kept as SignedIn).member, spaces: encoded }
          : undefined,
      );
    },
  };
}
