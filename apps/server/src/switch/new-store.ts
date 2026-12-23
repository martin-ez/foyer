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

/** What today's store hands over when Google Calendar is turned on in the new app: the access each
 *  member gave Foyer to their Google account, and the calendars of their own they chose to see. */
export type MovedGoogle = {
  connections: {
    member_id: string;
    refresh_token: string;
    scopes: string;
    time_zone: string;
    /** 1 while Google accepts the access, and 0 once the member has to connect again. */
    connected: number;
  }[];
  otherCalendars: {
    id: string;
    member_id: string;
    google_calendar_id: string;
    name: string;
    busy_only: number;
  }[];
};

/** The new store of the household a store of today's is for, both of which have the household's
 *  name. */
export function newStoreOf(bindings: Env, name = theHouseholdName): DurableObjectStub<Documents> {
  return bindings.DOCUMENTS.getByName(name);
}
