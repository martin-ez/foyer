import type { Documents } from "../documents/documents";
import { theHouseholdName } from "../households";

/** What today's store hands over at the switch: who can sign in, their sessions, and the keys their
 *  Shortcuts capture with, as its tables hold them. Secrets are only hashes. */
export type MovedSignIns = {
  people: { member_id: string; email: string; google_subject: string }[];
  sessions: {
    id: string;
    token_hash: string;
    member_id: string;
    created_at: number;
    last_used_at: number;
  }[];
  captureKeys: {
    id: string;
    member_id: string;
    token_hash: string;
    created_at: number;
    last_used_at: number | null;
    captures_day: string | null;
    captures: number;
  }[];
};

/** The new store of the household a store of today's is for, both of which have the household's
 *  name. */
export function newStoreOf(bindings: Env, name = theHouseholdName): DurableObjectStub<Documents> {
  return bindings.DOCUMENTS.getByName(name);
}
