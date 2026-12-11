import type { Place } from "../cards/card-contents";

/** Would open the first nine places with ⌘1 to ⌘9 on a keyboard, but the iPad app hears no key
 *  commands yet, so it does nothing there. */
export function usePlaceKeys(_places: readonly Place[], _open: (place: Place) => void): void {}
