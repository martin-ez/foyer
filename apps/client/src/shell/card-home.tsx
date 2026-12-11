import { createContext, use, useEffect, useMemo, useState } from "react";
import type { HostInstance } from "react-native";
import { useInFront } from "./in-front";

/** A place's paper that says where its card rises out of and goes back into: its `view`, and how
 *  it `lies` there, turned `turn` degrees. */
export type HomeView = { view: HostInstance; lies: "piled" | "open"; turn: number };

/** What the frame keeps of the papers that say where their place's card lies. */
export type CardHomes = {
  /** Says where paper `id` lies, or, with null, that it no longer says. */
  say: (id: number, home: HomeView | null) => void;
  /** Whether the card of the view in front is travelling between its paper and the row, so a pile
   *  leaves it out rather than drawing it twice. */
  away: boolean;
};

/** The papers' homes, kept by the frame around the views. */
export const CardHomesContext = createContext<CardHomes | null>(null);

let lastId = 0;

/** Says, while the calling view is in front and `on`, that the paper the given ref is put on is
 *  its place's card, lying in a pile, turned `turn` degrees, or open on the desk. Gives that ref,
 *  and whether the card is `away`, travelling between there and the row, so the pile leaves it
 *  out. */
export function useCardHome(
  lies: "piled" | "open",
  { turn = 0, on = true }: { turn?: number; on?: boolean } = {},
): { ref: (view: HostInstance | null) => void; away: boolean } {
  const homes = use(CardHomesContext);
  const inFront = useInFront();
  const [id] = useState(() => {
    lastId += 1;
    return lastId;
  });
  const [view, setView] = useState<HostInstance | null>(null);
  const says = on && inFront && view !== null;
  const say = homes?.say;
  useEffect(() => {
    if (!say || !says || !view) return;
    say(id, { view, lies, turn });
    return () => say(id, null);
  }, [say, says, id, view, lies, turn]);
  return useMemo(() => ({ ref: setView, away: says && (homes?.away ?? false) }), [says, homes]);
}
