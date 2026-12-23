import { createContext, use, useState, useSyncExternalStore } from "react";
import { useStore } from "../frame/store";
import type { At, Editor, On, WantedCaret } from "./editor";

export const EditorContext = createContext<Editor>(null as unknown as Editor);

/** What someone writes on the pages around. */
export function useEditor(): Editor {
  return use(EditorContext);
}

/** What tells the field of a row or a title from others, even when two pages in sight have the same. */
export type Field = Pick<At, "paper" | "id" | "isTitle">;

/** Where someone is, for one row or title alone, or null while they're elsewhere. */
export function useOn(at: Field): On | null {
  const { on } = useEditor();
  return useSyncExternalStore(on.follow, () => {
    const now = on.get();
    return now && isAt(now, at) ? now : null;
  });
}

/** What someone is typing here in the item or the line `id`, on whichever page they do, or null. */
export function useTyped(id: string): string | null {
  const { on } = useEditor();
  return useSyncExternalStore(on.follow, () => {
    const now = on.get();
    return now?.id === id ? now.text : null;
  });
}

/** The caret the field of one row or title has to take, or null. */
export function useWanted(at: Field): WantedCaret | null {
  const { wanted, on } = useEditor();
  return useSyncExternalStore(wanted.follow, () => {
    const [caret, now] = [wanted.get(), on.get()];
    return caret?.id === at.id && now && isAt(now, at) ? caret : null;
  });
}

/** What someone types in a panel, from `nothing`, and what there was `before` they did. Both start
 *  over once they take something back, since what they typed may have gone with it. */
export function useTypedInPanel<Typed, Before>(nothing: Typed, look: () => Before) {
  const at = useStore(useEditor().timesTakenBack);
  const start = () => ({ at, typed: nothing, before: look() });
  const [kept, setKept] = useState(start);
  const now = kept.at === at ? kept : start();
  if (now !== kept) setKept(now);
  return { ...now, setTyped: (typed: Typed) => setKept({ ...now, typed }) };
}

function isAt(on: On, { paper, id, isTitle }: Field): boolean {
  return on.id === id && on.paper === paper && on.isTitle === isTitle;
}
