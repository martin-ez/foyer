import { useEffect, useState } from "react";
import { handleDevLink } from "../shell/dev-links";
import { useHousehold } from "../shell/household";
import { setTestHooks } from "../shell/test-hooks";
import { AllCards } from "./all-cards";
import { cardPlaces, placeName } from "./card-order";

/** Draws nothing until a check calls `foyerTest.showAllCards(from)`, or the iPad follows
 *  `foyer://dev/all-cards?from=<name>`, then shows the view of all the cards over the app, opened
 *  from the card named `from`, or Today's. Tapping a card to open it, or Close, hides it. Put it
 *  last in the frame. Null in production builds, which leave it out. */
export const AllCardsWhenAsked = __DEV__ ? WhenAsked : null;

function WhenAsked() {
  const { member, state } = useHousehold();
  const [from, setFrom] = useState<string | null>(null);
  useEffect(() => setTestHooks({ showAllCards: (name) => setFrom(name ?? "Today") }), []);
  useEffect(
    () => handleDevLink("all-cards", (params) => setFrom(params.get("from") ?? "Today")),
    [],
  );
  if (from === null) return null;
  const place = cardPlaces(member.id, state.spaces).find(
    (place) => placeName(place, state.spaces) === from,
  );
  return (
    <AllCards
      from={place ?? { kind: "today" }}
      onOpen={() => setFrom(null)}
      onClose={() => setFrom(null)}
    />
  );
}
