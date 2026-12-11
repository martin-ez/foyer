import { a4Portrait, type PageSize } from "@foyer/shared";
import { type ReactNode, useMemo, useRef, useState } from "react";
import {
  Animated,
  type HostInstance,
  type LayoutChangeEvent,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { moveAt, reducingMotion } from "../design/motion";
import { useLayout } from "../design/styles";
import { paces } from "../design/tokens";
import { useCardHome } from "../shell/card-home";
import { useSheetsOverList } from "../shell/sheets";
import {
  type Box,
  backCoverEdge,
  besideList,
  deskBeside,
  deskHeightFor,
  pageSpread,
  type Span,
  spreadAmount,
  spreading,
} from "./beside-list";
import {
  BackCover,
  BringListBackContext,
  type NextPage,
  PageBar,
  type PageKind,
  type Turning,
  TurningEdge,
} from "./page-bar";
import { type FittedPage, PageFitContext, type PageFitting, type PageSpreading } from "./page-fit";
import { PageToolsHolder } from "./page-tools";
import { deskMargin, type Size } from "./sheet-camera";

type Spread = { width: number; byLayout: boolean };

/** A view's page, `children`, beside its list on a wide screen, under its bar, which holds the
 *  page's tools, with sheets over the list. Spreading it widens its column until it has the whole
 *  width. Otherwise, the title, which then holds the tools, the list and the page stack. */
export function PageBesideList({
  kind,
  beside = true,
  title,
  list,
  page,
  aside,
  where,
  turning,
  onSpread,
  onTurn,
  next,
  cover,
  children,
}: {
  /** What the page is: a notebook's or a day's. */
  kind: PageKind;
  beside?: boolean;
  /** The view's title row, above the list, or across the view once the page has spread. */
  title: ReactNode;
  list: ReactNode;
  /** The page's size, which sizes its column; without it, there's no bar. */
  page?: PageSize;
  /** The room the page needs beside its left edge, beside the list and with the whole width, for
   *  what's printed there, such as a day's hours. */
  aside?: number;
  /** Where the page is, such as Page 11 of 12, said in its bar. */
  where?: string;
  turning?: Turning;
  /** Told whether the page has spread from beside the list, as far as it has. */
  onSpread?: (spread: boolean) => void;
  /** Turns to the next page, from its edge peeking in at the right while it has spread. */
  onTurn?: () => void;
  /** What's printed on the next page, which its edge shows. */
  next?: NextPage;
  /** The colour of the notebook's back cover, which lies in the next page's place after its last
   *  page. */
  cover?: string;
  children: ReactNode;
}) {
  const layout = useLayout();
  const [view, setView] = useState<Size | null>(null);
  const [titleHeight, setTitleHeight] = useState(0);
  const [besideFitted, setBesideFitted] = useState<FittedPage | null>(null);
  const [fitted, setFitted] = useState<FittedPage | null>(null);
  const [spread, setSpread] = useState<Spread | null>(null);
  const widths =
    layout.wide && beside && page && view
      ? pageSpread(view, page, layout, besideFitted?.width, aside)
      : null;
  const width = spread?.width ?? widths?.beside.width ?? 0;
  const amount = widths ? spreadAmount(widths, width) : 0;
  const lies = !layout.wide || !beside ? "stacked" : amount > 0 && page ? "spread" : "beside";
  const listRef = useRef<HostInstance>(null);
  useSheetsOverList(listRef, lies === "beside");
  const home = useCardHome("open", { on: layout.wide });

  const latest = useRef({ widths, onSpread });
  latest.current = { widths, onSpread };
  const told = useRef(false);
  const motion = useRef<Animated.CompositeAnimation | null>(null);
  const spreadTo = useRef((next: Spread | null) => {
    const { widths, onSpread } = latest.current;
    const spreads = next !== null && widths !== null && spreadAmount(widths, next.width) > 0;
    setSpread(spreads ? next : null);
    if (told.current !== spreads) {
      told.current = spreads;
      onSpread?.(spreads);
    }
  }).current;
  const moveTo = (to: "whole" | "beside") => {
    motion.current?.stop();
    if (!widths) return;
    const toWidth = to === "whole" ? widths.whole.width : widths.beside.width;
    if (reducingMotion()) {
      spreadTo(to === "beside" ? null : { width: toWidth, byLayout: true });
      return;
    }
    const moving = new Animated.Value(width);
    moving.addListener(({ value }) => spreadTo({ width: value, byLayout: true }));
    const animation = moveAt(moving, toWidth, paces.travelIn, false);
    motion.current = animation;
    animation.start(({ finished }) => {
      moving.removeAllListeners();
      if (finished) spreadTo(to === "beside" ? null : { width: toWidth, byLayout: true });
    });
  };
  const bringListBack = () => moveTo("beside");

  const onWidth = useRef((width: number) => {
    motion.current?.stop();
    spreadTo({ width, byLayout: false });
  }).current;
  const besideWidth = widths?.beside.width;
  const wholeWidth = widths?.whole.width;
  const room = widths ? widths.column.width - deskBeside(aside) - deskMargin : undefined;
  const byLayout = spread?.byLayout ?? true;
  const pageSpreading = useMemo<PageSpreading | undefined>(
    () =>
      besideWidth !== undefined &&
      wholeWidth !== undefined &&
      room !== undefined &&
      lies !== "stacked"
        ? { beside: besideWidth, whole: wholeWidth, room, width, byLayout, onWidth }
        : undefined,
    [besideWidth, wholeWidth, room, width, byLayout, lies, onWidth],
  );
  const fitting = useMemo<PageFitting>(
    () => ({
      fit: lies === "spread" ? "width" : "page",
      aside: lies === "stacked" ? undefined : aside,
      onFitted: lies === "beside" ? setBesideFitted : setFitted,
      spread: pageSpreading,
    }),
    [lies, aside, pageSpreading],
  );

  const at = lies === "beside" && view ? besideList(view, page ?? a4Portrait, layout, aside) : null;
  const across = lies === "spread" && widths && view ? spreading(widths, amount, view.width) : null;
  const measure = ({ nativeEvent }: LayoutChangeEvent) =>
    setView({ width: nativeEvent.layout.width, height: nativeEvent.layout.height });
  const edgeTop = fitted?.top ?? 0;
  const desk = page && view ? deskHeightFor(page, at ? at.pageWidth : width) : undefined;
  const nextPageHeight = desk === undefined ? undefined : Math.max(0, desk - deskMargin);
  const shownWidth = widths ? Math.min(width, widths.whole.width) : 0;
  const scale = page && page.width > 0 ? shownWidth / page.width : 0;

  return (
    <BringListBackContext value={bringListBack}>
      <PageToolsHolder inTitle={lies !== "beside"} compact={!layout.wide}>
        <View style={styles.fill} onLayout={measure}>
          <View ref={listRef} style={[styles.above, lies === "beside" ? placed(at?.list) : null]}>
            <View
              style={styles.above}
              onLayout={({ nativeEvent }) => setTitleHeight(nativeEvent.layout.height)}
            >
              {title}
            </View>
            <View
              style={
                lies === "beside"
                  ? styles.fill
                  : lies === "spread"
                    ? pushed(across?.list, amount, (view?.height ?? 0) - titleHeight)
                    : styles.natural
              }
            >
              {list}
            </View>
          </View>
          <View ref={home.ref} style={lies === "beside" ? placed(at?.page) : styles.fill}>
            {lies === "beside" && page ? (
              <PageBar
                kind={kind}
                where={where}
                turning={turning}
                width={besideFitted?.width ?? at?.pageWidth}
                inset={Math.max(0, (aside ?? 0) - deskMargin)}
                onWholeWidth={() => moveTo("whole")}
              />
            ) : null}
            <View
              style={
                lies === "spread"
                  ? column(across?.page, desk)
                  : [styles.fill, lies === "beside" ? { maxHeight: desk } : null]
              }
            >
              <PageFitContext value={fitting}>{children}</PageFitContext>
            </View>
            {lies === "spread" ? (
              <View
                style={[column(across?.edge, nextPageHeight), amount < 1 ? styles.clipped : null]}
              >
                {onTurn ? (
                  <TurningEdge
                    kind={kind}
                    top={edgeTop}
                    next={next}
                    scale={scale}
                    onTurn={onTurn}
                  />
                ) : cover ? (
                  <BackCover colour={cover} top={edgeTop} width={backCoverEdge(layout)} />
                ) : null}
              </View>
            ) : null}
          </View>
        </View>
      </PageToolsHolder>
    </BringListBackContext>
  );
}

function placed(box: Box | undefined): ViewStyle {
  if (!box) return styles.away;
  return { position: "absolute", ...box };
}

function column(span: Span | undefined, maxHeight?: number): ViewStyle {
  if (!span) return styles.away;
  return { position: "absolute", top: 0, bottom: 0, maxHeight, ...span };
}

function pushed(span: Span | undefined, amount: number, height: number): ViewStyle {
  if (!span || amount >= 1) return styles.away;
  return { position: "absolute", top: "100%", height: Math.max(0, height), ...span };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  above: { zIndex: 1 },
  natural: { flexShrink: 0 },
  away: { display: "none" },
  clipped: { overflow: "hidden" },
});
