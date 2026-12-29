import { Dimensions } from "react-native";
import { type Box, boxOf, isIn, placeAt } from "../calendar/day-grounds";
import { tapFinger } from "../design/haptics";
import { clearOfSides } from "../frame/clear-of-sides";
import { spotOf } from "../frame/drop-spots";
import { elementUnder } from "../frame/page-pointers";
import { cardHeight } from "./card-height";
import type { HoldHost } from "./hold";
import type { Opener, Over } from "./holding";
import { type PageRows, placeUnder } from "./place-under";

/** A point of the window. */
export type Point = { x: number; y: number };

/** What happens to held rows as they're carried over the screen: where their card goes, the page
 *  that scrolls and which way, and what they're over. */
export type Carried = {
  placeCard: (card: HTMLElement, point: Point) => void;
  scrolls: (point: Point) => { page: HTMLElement | null; way: -1 | 0 | 1 };
  over: (point: Point) => Over | null;
};

const leans = -1.2;

const onPage = { above: 62, left: -20, right: 46, follows: 0.6, inside: 34, clear: 66, edge: 70 };
const aroundOpener = { sides: 12, above: 16, below: 12 };

/** Rows carried over the one page of a phone, with the spaces along the bottom, or over the hours
 *  that open in place of its list. */
export function carriedOnPage(host: HoldHost, from: Point): Carried {
  const { holding, scale, top, parts, hours } = host;
  const { views, isOnHours } = holding;
  const spacesTop = () => windowHeight() - (views.spaces?.offsetHeight ?? 0);
  const opens: Opener = {
    open: () => {
      tapFinger();
      hours?.open();
    },
  };
  let opener: Box | null = null;
  const isAtOpener = (point: Point): boolean => {
    if (!isOnHours.get()) {
      const element = hours?.opener();
      opener = element ? around(boxOf(element), scale) : null;
    }
    if (opener && isIn(opener, point)) return true;
    opener = null;
    return false;
  };
  return {
    placeCard: (card, { x, y }) => {
      const wereInside = holding.held.get()?.wereInside ?? false;
      const across = (x - from.x + (wereInside ? onPage.inside * scale : 0)) * onPage.follows;
      const left = Math.max(onPage.left * scale, Math.min(onPage.right * scale, across));
      const down = Math.min(y - onPage.above * scale, spacesTop() - onPage.clear * scale);
      show(card, left, down);
    },
    scrolls: (point) => {
      if (isAtOpener(point)) return { page: parts.scroll, way: 0 };
      const { y } = point;
      const [high, low] = [top + onPage.edge * scale, spacesTop() - onPage.edge * scale];
      return { page: parts.scroll, way: y < high ? -1 : y > low && y < spacesTop() ? 1 : 0 };
    },
    over: (point) => {
      if (isAtOpener(point)) return isOnHours.get() ? null : { opens };
      if (isOnHours.get()) {
        const place = point.y < top ? null : hours?.placeAt(point);
        const on = place ? holding.goesOn(place) : null;
        return on && { on };
      }
      if (point.y > spacesTop()) return spaceUnder(views.tiles, point);
      const held = holding.held.get();
      if (!held || !holding.canLandOn(host.paper)) return null;
      const place = placeUnder(host, held, { y: point.y, across: point.x - from.x });
      return place && { paper: host.paper, place };
    },
  };
}

function around({ left, right, top, bottom }: Box, scale: number): Box {
  const { sides, above, below } = aroundOpener;
  return {
    left: left - sides * scale,
    right: right + sides * scale,
    top: top - above * scale,
    bottom: bottom + below * scale,
  };
}

const across = { left: -26, goesInside: 90, top: 90, bottom: 70 };

/** Rows carried over the `pages` that show side by side on a wide screen, the days of the calendar,
 *  the blocks of the levels above and the menu, by a mouse or by a finger. */
export function carriedAcross(
  host: HoldHost,
  from: Point,
  { pages, byMouse }: { pages: ReadonlySet<PageRows>; byMouse: boolean },
): Carried {
  const { holding, scale } = host;
  const downAt = cardHeight(byMouse, scale);
  const leftOf = ({ parts }: PageRows) => parts.page?.getBoundingClientRect().left ?? 0;
  const startedAt = leftOf(host);
  let under: PageRows | null = null;
  return {
    placeCard: (card, { x, y }) => {
      const sizes = { width: card.offsetWidth, screen: windowWidth() };
      const down = downAt(y, { card: card.offsetHeight, screen: windowHeight() });
      show(card, clearOfSides(x + across.left * scale, sizes), down);
    },
    scrolls: ({ y }) => {
      const isLow = y > windowHeight() - across.bottom * scale;
      return {
        page: under?.parts.scroll ?? null,
        way: y < across.top * scale ? -1 : isLow ? 1 : 0,
      };
    },
    over: ({ x, y }) => {
      const element = elementUnder({ x, y });
      const spot = spotOf(element);
      under = [...pages].find(({ parts }) => parts.page?.contains(element)) ?? null;
      if (spot) return holding.takes(spot) ? { spot } : null;
      const place = placeAt({ x, y });
      if (place && place.over !== "list") {
        const on = holding.goesOn(place);
        return on && { on };
      }
      const held = holding.held.get();
      if (!under || !held || !holding.canLandOn(under.paper)) return null;
      const isHome = under.paper === host.paper;
      const moved = x - from.x - (leftOf(under) - startedAt);
      const landing = placeUnder(
        under,
        { ...held, wereInside: isHome && held.wereInside },
        { y, across: isHome ? moved : moved - across.goesInside * scale },
      );
      return landing && { paper: under.paper, place: landing };
    },
  };
}

const windowHeight = () => Dimensions.get("window").height;
const windowWidth = () => Dimensions.get("window").width;

function show(card: HTMLElement, left: number, down: number) {
  card.style.transform = `translate(${left}px, ${down}px) rotate(${leans}deg)`;
  card.style.opacity = "1";
}

function spaceUnder(tiles: ReadonlyMap<string, HTMLElement>, { x, y }: Point): Over | null {
  let nearest: { spaceId: string; far: number } | null = null;
  for (const [spaceId, tile] of tiles) {
    const { left, right, top, bottom } = tile.getBoundingClientRect();
    const far = Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));
    if (!nearest || far < nearest.far) nearest = { spaceId, far };
  }
  return nearest && { spaceId: nearest.spaceId };
}
