import { useOpenThing } from "../frame/open-things";
import { useStore } from "../frame/store";
import { AlongBottom } from "./along-bottom";
import { SortingBar } from "./sorting-bar";
import { useSorting } from "./sorting-context";

/** What shows over the Inbox while someone sorts it. */
export function SortingTools() {
  const sorting = useSorting();
  const lit = useStore(sorting.lit);
  const dating = useStore(sorting.dating);
  useOpenThing("writing", lit !== null, () => sorting.stop());
  useOpenThing("panel", dating, () => sorting.dating.set(false));
  if (!lit) return null;
  return (
    <AlongBottom page={lit.paper.pageId}>
      <SortingBar lit={lit} />
    </AlongBottom>
  );
}
