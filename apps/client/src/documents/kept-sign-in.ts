import { fromJsonString, toJsonString } from "@bufbuild/protobuf";
import { type Member, MemberSchema } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import type { KeptSignIn } from "../session/session";
import type { KeptLeaving } from "./leaving";
import { browserStorage } from "./sync/browser-storage";

const key = "foyer-documents-member";
const leavingKey = "foyer-documents-signed-out";

/** Whether someone signed out on this browser without the backend knowing yet. */
export const keptLeaving: KeptLeaving = {
  read: () => {
    try {
      return localStorage.getItem(leavingKey) !== null;
    } catch {
      return false;
    }
  },
  write: (leaving) => {
    try {
      if (leaving) localStorage.setItem(leavingKey, "true");
      else localStorage.removeItem(leavingKey);
    } catch {}
  },
};

/** Who the new app last opened as on this browser, to open as them again without a connection. When
 *  their session ends, or someone else signs in, what the browser holds of their household is
 *  forgotten, but for what they did that wasn't sent. */
export const keptSignIn: KeptSignIn = {
  member: async () => readMember(),
  async signedIn(member) {
    const before = readMember();
    if (before && before.id !== member.id) await forgetCopy(before.id);
    try {
      localStorage.setItem(key, toJsonString(MemberSchema, member));
    } catch {}
  },
  async ended(memberId) {
    forgetMember();
    await forgetCopy(memberId);
  },
};

/** Forgets who the new app last opened as on this browser, and everything it holds of theirs. */
export async function forgetSignIn(): Promise<void> {
  const member = readMember();
  forgetMember();
  if (member) await browserStorage(member.id).forgetAll();
}

async function forgetCopy(memberId: string): Promise<void> {
  const storage = browserStorage(memberId);
  await storage.forgetCopy();
  await storage.close();
}

function readMember(): Member | null {
  try {
    const kept = localStorage.getItem(key);
    return kept === null ? null : fromJsonString(MemberSchema, kept);
  } catch {
    return null;
  }
}

function forgetMember(): void {
  try {
    localStorage.removeItem(key);
  } catch {}
}
