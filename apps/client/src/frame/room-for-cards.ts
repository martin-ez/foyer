import { useWindowDimensions } from "react-native";
import { useDesign } from "../design/design";
import { holdCards, wideLayout } from "./columns";
import { useFrame } from "./frame-context";
import { useStore } from "./store";
import { companionOf } from "./trail";

/** Whether the columns of a wide screen have room for a card at their foot now, which they don't in a
 *  narrow window with very large text. */
export function useRoomForCards(): boolean {
  const { beside } = useDesign();
  const { width } = useWindowDimensions();
  const { places, library } = useFrame();
  const { trail } = useStore(places.place);
  const { columns } = wideLayout(
    [...trail, ...companionOf(trail, library.besideOf)],
    width,
    beside,
    library.isWhole,
  );
  return holdCards(columns, beside);
}
