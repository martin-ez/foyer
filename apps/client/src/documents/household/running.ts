import { Store } from "../frame/store";
import type { Household } from "./household";

/** The household the new app has open now, or null while nobody is signed in. */
export const running = new Store<Household | null>(null);
