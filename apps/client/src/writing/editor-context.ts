import { createContext, use, useState, useSyncExternalStore } from "react";
import { useStore } from "../frame/store";
import { useHousehold, useRead } from "../household/household-context";
import type { Writer } from "../sync/sync";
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

/** Whether this device's person can write in a row or a title now, which they may already be on, or
 *  where someone else may be the `writer`. */
export function useCanWrite(id: string, isOn: boolean, writer: Writer | null): boolean {
  const editor = useEditor();
  const { connection, staysOpen } = useHousehold();
  const isOnline = useStore(connection.online);
  const isKeptOpen = useRead(staysOpen, (kept) => kept === id);
  return (isOn || writer === null) && (isOnline || isKeptOpen || editor.canWrite(id));
}

/** The caret the field of one row or title has to take, or null. */
export function useWanted(at: Field): WantedCaret | null {
  const { wanted, on } = useEditor();
  return useSyncExternalStore(wanted.follow, () => {
    const [caret, now] = [wanted.get(), on.get()];
    return caret?.id === at.id && now && isAt(now, at) ? caret : null;
  });
}

/** What's open in the `part` of a panel, from `first`, and what opens something else there. It stays
 *  as it is when the panel changes places, from the keyboard's to a card over the page. */
export function useOpenInPanel<Opens extends string>(part: string, first: Opens) {
  const { openInPanel } = useEditor();
  const open = (useRead(openInPanel, (now) => now[part]) as Opens | undefined) ?? first;
  const setOpen = (next: Opens) => {
    if (next === open) return;
    const { [monthPart]: _, ...others } = openInPanel.get();
    openInPanel.set({ ...others, [part]: next });
  };
  return [open, setOpen] as const;
}

/** The month a panel is on, for a picker there to start from, and what notes the one it turned to.
 *  It stays when the panel changes places, and starts over once something else opens in it. */
export function useMonthInPanel() {
  const { openInPanel } = useEditor();
  const [startsAt] = useState(() => openInPanel.get()[monthPart]);
  const turnedTo = (month: string) => {
    openInPanel.set({ ...openInPanel.get(), [monthPart]: month });
  };
  return { startsAt, turnedTo };
}

const monthPart = "month";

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
