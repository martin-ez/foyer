import { createContext, use, useCallback, useSyncExternalStore } from "react";
import type { Editor, On, WantedCaret } from "./editor";

export const EditorContext = createContext<Editor>(null as unknown as Editor);

/** What someone writes on the pages around. */
export function useEditor(): Editor {
  return use(EditorContext);
}

/** Where someone is, for the row or the title `id` alone, or null while they're elsewhere. */
export function useOn(id: string): On | null {
  const { on } = useEditor();
  const look = () => {
    const now = on.get();
    return now?.id === id ? now : null;
  };
  return useSyncExternalStore(on.follow, look);
}

/** The caret the field of `id` has to take, or null. */
export function useWanted(id: string): WantedCaret | null {
  const { wanted } = useEditor();
  const look = useCallback(() => {
    const now = wanted.get();
    return now?.id === id ? now : null;
  }, [wanted, id]);
  return useSyncExternalStore(wanted.follow, look);
}
