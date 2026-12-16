import type { PageGuides, PageSize } from "@foyer/shared";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { afterNextPaint, reducingMotion } from "../design/motion";
import { Motion, MovedView } from "../design/motion-value";
import type { MovedLook } from "../design/moved-look";
import { holdMoving } from "../design/stillness";
import { clipped } from "../design/styles";
import { colours, notebookPrint, paces, spacing } from "../design/tokens";

/** The guides of an item's page, `guides`, printed again as they change: the old fade under the
 *  page's paper, then the new print top to bottom, or dissolve in with Reduce Motion on. Gives the
 *  guides the desk prints now, and the paper over them, to lay under everything on the page. */
export function useGuidesReprint(
  pageId: string,
  guides: PageGuides | null,
  size: PageSize,
): { printed: PageGuides | null; paper: ReactNode } {
  const [shown, setShown] = useState({ pageId, guides });
  const [covered] = useState(() => new Motion(0));
  const [revealed] = useState(() => new Motion(0));
  const samePage = shown.pageId === pageId;
  if (!samePage) setShown({ pageId, guides });
  const printed = samePage ? shown.guides : guides;
  const printedNow = useRef(printed);
  printedNow.current = printed;

  useEffect(() => {
    if (guides === null || guides === printedNow.current) return;
    const moving = holdMoving();
    let going = true;
    revealed.set(0);
    const reveal = () => {
      if (!going) return;
      const landed = () => {
        covered.set(0);
        revealed.set(0);
        moving();
      };
      if (reducingMotion()) covered.to(0, paces.dissolve, landed);
      else revealed.to(1, paces.print, landed);
    };
    covered.to(1, paces.fade, ({ finished }) => {
      if (!finished || !going) return;
      afterNextPaint(() => {
        if (!going) return;
        setShown({ pageId, guides });
        afterNextPaint(reveal);
      });
    });
    return () => {
      going = false;
      covered.set(0);
      revealed.set(0);
      moving();
    };
  }, [guides, pageId, covered, revealed]);

  if (guides === null) return { printed, paper: null };
  const { top, sides, bottom } = notebookPrint.guides;
  const box = {
    left: sides - spacing.extraSmall,
    top: top - spacing.extraSmall,
    width: size.width - 2 * sides + 2 * spacing.extraSmall,
    height: size.height - top - bottom + 2 * spacing.extraSmall,
  };
  const paper = (
    <View aria-hidden style={[styles.box, box]}>
      <MovedView motion={revealed} look={printsDown(box.height)} style={styles.fill}>
        <MovedView motion={covered} look={fades} style={styles.paper}>
          {null}
        </MovedView>
      </MovedView>
    </View>
  );
  return { printed, paper };
}

const fades: MovedLook = { opacity: { at: [0, 1], is: [0, 1] } };

function printsDown(height: number): MovedLook {
  return { translateY: { at: [0, 1], is: [0, height] } };
}

const styles = StyleSheet.create({
  box: { position: "absolute", zIndex: -1, pointerEvents: "none", ...clipped },
  fill: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  paper: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colours.page,
  },
});
