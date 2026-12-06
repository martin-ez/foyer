import { useEffect, useState } from "react";
import { handleDevLink } from "../shell/dev-links";
import { useHousehold } from "../shell/household";
import { setTestHooks } from "../shell/test-hooks";
import { AllCards } from "./all-cards";
import { cardPlaces, placeName } from "./card-order";

/** Shows the view of all the cards over the app when a check calls `foyerTest.showAllCards`, or
 *  the iPad follows `foyer://dev/all-cards?from=<name>`, until a card or Close is tapped. Null in
 *  production builds. */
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
