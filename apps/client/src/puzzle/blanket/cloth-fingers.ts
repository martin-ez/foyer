import { type Cloth, clothsOf, placeOnBoard, squaresUnder } from "@foyer/shared";
import { type Drawn, drawnSquare } from "../../design/drawn-square";
import { holdMoving } from "../../design/stillness";
import { fingerHolds } from "../../frame/finger";
import { followPointers } from "../../frame/page-pointers";
import { takeFinger } from "../../frame/taken-finger";
import type { BlanketGame } from "./blanket-game";
import { type BlanketLayout, cornerUnder, cutLines, isInside, placeBeside } from "./board-layout";
import type { LayingHands } from "./laying-hands";

const strays = 8;
const aboveFinger = 64;

type Handled = {
  moved: (point: Drawn) => void;
  /** Told once the finger let go, or `null` when the device took it away. */
  ended: (as: "tap" | "drag" | null) => void;
};

/** Lets a finger or a mouse on `element` take, carry and lay the cloths of a blanket, and cut the long
 *  one, until what it gives is called. The page never scrolls with it. */
export function followClothFingers(element: HTMLElement, hands: LayingHands): () => void {
  const { game, carried } = hands;
  let end: ((isLetGo: boolean) => void) | null = null;

  const pointOf = (event: PointerEvent): Drawn => {
    const { left, top } = element.getBoundingClientRect();
    const { scale, whole } = hands.layout;
    return {
      x: (event.clientX - left) / scale + whole.x,
      y: (event.clientY - top) / scale + whole.y,
    };
  };

  const press = (event: PointerEvent) => {
    if (event.button !== 0 || end || game.isOver) return;
    game.putDown();
    const from = pointOf(event);
    const index = clothAt(game, hands.layout, from);
    if (index !== null) return follow(event, carry(event, from, index));
    const along = lineAt(game, hands.layout, from);
    if (along === null) return;
    follow(event, {
      moved: () => {},
      ended: (as) => (as === "tap" ? hands.cut(along) : undefined),
    });
  };

  const carry = (event: PointerEvent, from: Drawn, index: number): Handled => {
    const cloth = clothsOf(game.blanket, game.shown.get().laid.cut)[index] as Cloth;
    const { isBeside, ...at } = hands.whereIs(index);
    const above = event.pointerType === "touch" ? aboveFinger : 0;
    const by = isBeside ? { x: 0, y: 0 } : { x: at.x - from.x, y: at.y - from.y };
    const hangs = ({ x, y }: Drawn): Drawn => ({ x: x + by.x, y: y + by.y - above });
    let isOff = false;
    const moved = (point: Drawn) => {
      const middle = hangs(point);
      carried.follow(middle);
      const under = cornerUnder(hands.layout, game.blanket, cloth, middle);
      isOff = under.isOff;
      game.holdOver(under.corner);
    };
    const ended: Handled["ended"] = (as) => {
      if (as === null) return hands.letGo("back");
      if (as === "tap") return hands.letGo("tapped");
      const isOver = game.shown.get().held?.over !== null;
      hands.letGo(isOff ? "beside" : isOver ? "here" : "back");
    };
    carried.take(at, hangs(from), isBeside);
    game.takeHold(index);
    moved(from);
    return { moved, ended };
  };

  const follow = ({ pointerId, clientX, clientY }: PointerEvent, { moved, ended }: Handled) => {
    const giveBack = [holdMoving(), takeFinger()];
    fingerHolds.set("sheet");
    let isTap = true;
    const stopHearing = followPointers({
      moved: (now) => {
        if (now.pointerId !== pointerId) return;
        const far = Math.hypot(now.clientX - clientX, now.clientY - clientY);
        if (far / hands.layout.scale >= strays) isTap = false;
        moved(pointOf(now));
      },
      ended: (now) => {
        if (now.pointerId === pointerId) end?.(now.type !== "pointercancel");
      },
    });
    end = (isLetGo) => {
      end = null;
      stopHearing();
      for (const give of giveBack) give();
      fingerHolds.set(null);
      ended(!isLetGo ? null : isTap ? "tap" : "drag");
    };
  };

  const stopsScroll = (event: Event) => {
    if (end) event.preventDefault();
  };
  element.addEventListener("pointerdown", press);
  element.addEventListener("touchmove", stopsScroll, { passive: false });
  return () => {
    end?.(false);
    element.removeEventListener("pointerdown", press);
    element.removeEventListener("touchmove", stopsScroll);
  };
}

/** The cloth at a point: the one laid last of those on the board there, or the one that waits there
 *  beside it. Null for none. */
export function clothAt(
  { blanket, shown }: Pick<BlanketGame, "blanket" | "shown">,
  layout: BlanketLayout,
  point: Drawn,
): number | null {
  const { laid, order } = shown.get();
  const cloths = clothsOf(blanket, laid.cut);
  const { size } = blanket;
  const [x, y] = [Math.floor(point.x / drawnSquare), Math.floor(point.y / drawnSquare)];
  const isOnBoard = Math.min(x, y) >= 0 && Math.max(x, y) < size;
  const covers = (index: number) => {
    const corner = placeOnBoard(blanket, laid.corners[index] as number);
    return squaresUnder(blanket, cloths[index] as Cloth, corner)?.includes(y * size + x);
  };
  const onTop = isOnBoard ? order.findLast(covers) : undefined;
  if (onTop !== undefined) return onTop;
  const beside = cloths.findIndex((_, index) => {
    if (laid.corners[index] !== null) return false;
    const place = placeBeside(layout, blanket, laid.cut, index);
    const { width, height } = place;
    return isInside({ x: place.x - width / 2, y: place.y - height / 2, width, height }, point);
  });
  return beside < 0 ? null : beside;
}

function lineAt({ shown }: BlanketGame, layout: BlanketLayout, point: Drawn): number | null {
  if (shown.get().laid.cut > 0) return null;
  return cutLines(layout).find((line) => isInside(line, point))?.along ?? null;
}
