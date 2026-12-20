import { a4Portrait, type PageSize } from "@foyer/shared";
import { createContext, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  type HostInstance,
  type LayoutChangeEvent,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { clipped, useLayout } from "../design/styles";
import { sizes } from "../design/tokens";
import { CaptureAside } from "../shell/capture-place";
import { useCardHome } from "../shell/card-home";
import { useCovered, useInFront } from "../shell/in-front";
import { usePaperTravel } from "../shell/place-swipe";
import { useSheetsOverList } from "../shell/sheets";
import {
  type Box,
  backCoverEdge,
  besideList,
  deskHeightFor,
  pageSpread,
  type Span,
  spreading,
} from "./beside-list";
import {
  BackCover,
  BringListBackContext,
  type NextPage,
  PageBar,
  type PageKind,
  PageStrip,
  type Turning,
  TurningEdge,
} from "./page-bar";
import { type FittedPage, PageFitContext, type PageFitting, type PageSpreading } from "./page-fit";
import { PageMap, PageMapContext } from "./page-map";
import { PageToolsHolder } from "./page-tools";
import { deskMargin, type Size } from "./sheet-camera";
import { WritingContext } from "./writing";
import { useZoomKeys } from "./zoom-keys";
import { useZoomSteps } from "./zoom-motion";
import { type StepWidths, spreadOf, stepSlop, widthAt } from "./zoom-steps";

/** How far a page beside a list has spread: not at all, `beside` it; across the width, or between
 *  there and beside the list, `spread`; or over the title row, `edge`, on its way to edge to edge,
 *  at it or closer. */
export type Spread = "beside" | "spread" | "edge";

/** How many points of desk lie before the column of a list beside a page on a wide screen, past
 *  its side margin, and none where the list isn't beside a page. */
export const DeskBeforeList = createContext(0);

/** A view's page, `children`, beside its list on a wide screen, under its bar, with sheets over
 *  the list. It zooms in steps, over the list and then edge to edge. Otherwise, the title, the list
 *  and the page stack. */
export function PageBesideList({
  kind,
  beside = true,
  title,
  list,
  page,
  aside,
  name,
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
  /** What the view is called, which the strip says edge to edge. */
  name: string;
  /** Where the page is, such as Page 11 of 12, said in its bar and its strip. */
  where?: string;
  turning?: Turning;
  /** Told how far the page has spread. */
  onSpread?: (spread: Spread) => void;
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
  const widths =
    layout.wide && beside && page && view
      ? pageSpread(view, page, layout, besideFitted?.width, aside)
      : null;
  const fittedWidth = widths?.beside.width;
  const acrossWidth = widths?.whole.width;
  const edgeWidth = widths?.edge.width;
  const steps = useMemo<StepWidths | null>(
    () =>
      fittedWidth !== undefined && acrossWidth !== undefined && edgeWidth !== undefined
        ? { fitted: fittedWidth, across: acrossWidth, edge: edgeWidth }
        : null,
    [fittedWidth, acrossWidth, edgeWidth],
  );
  const zoom = useZoomSteps(kind, steps);
  const [map] = useState(() => new PageMap());
  const inFront = useInFront();
  const layersInFront = useCovered();
  useZoomKeys(zoom, steps !== null && inFront && !layersInFront);
  const width = zoom.width ?? fittedWidth ?? 0;
  const { toAcross, toEdge } = steps ? spreadOf(steps, width) : { toAcross: 0, toEdge: 0 };
  const lies = !layout.wide || !beside ? "stacked" : toAcross > 0 && page ? "spread" : "beside";
  const spread: Spread = lies !== "spread" ? "beside" : toEdge > 0 ? "edge" : "spread";
  const listRef = useRef<HostInstance>(null);
  useSheetsOverList(listRef, lies === "beside");
  const home = useCardHome("open", { on: layout.wide });
  const travel = usePaperTravel(layout.wide);

  const tell = useRef(onSpread);
  tell.current = onSpread;
  useEffect(() => tell.current?.(spread), [spread]);

  const across =
    lies === "spread" && widths && view ? spreading(widths, toAcross, toEdge, view.width) : null;
  const left =
    across && steps && width <= widthAt(steps, "edge") + stepSlop ? across.left : undefined;
  const { byLayout, largest, onWidth, onLetGo, onCatch, onDoubleTap } = zoom;
  const pageSpreading = useMemo<PageSpreading | undefined>(
    () =>
      steps && largest !== null && lies !== "stacked"
        ? {
            smallest: steps.fitted,
            largest,
            edge: widthAt(steps, "edge"),
            covered: lies === "spread" ? sizes.strip * toEdge : 0,
            left,
            width,
            byLayout,
            onWidth,
            onLetGo,
            onCatch,
            onDoubleTap,
          }
        : undefined,
    [steps, largest, left, width, toEdge, byLayout, lies, onWidth, onLetGo, onCatch, onDoubleTap],
  );
  const margin = across?.margin;
  const fitting = useMemo<PageFitting>(
    () => ({
      fit: lies === "spread" ? "width" : "page",
      aside: lies === "stacked" ? undefined : aside,
      margin,
      onFitted: lies === "beside" ? setBesideFitted : setFitted,
      spread: pageSpreading,
    }),
    [lies, aside, margin, pageSpreading],
  );

  const laid =
    lies !== "stacked" && view ? besideList(view, page ?? a4Portrait, layout, aside) : null;
  const at = lies === "beside" ? laid : null;
  const measure = ({ nativeEvent }: LayoutChangeEvent) =>
    setView({ width: nativeEvent.layout.width, height: nativeEvent.layout.height });
  const edgeTop = fitted?.top ?? 0;
  const desk = page && view ? deskHeightFor(page, at ? at.pageWidth : width) : undefined;
  const nextPageHeight = desk === undefined ? undefined : Math.max(0, desk - deskMargin);
  const shownWidth = widths ? Math.min(width, widths.whole.width) : 0;
  const scale = page && page.width > 0 ? shownWidth / page.width : 0;
  const listHeight = (view?.height ?? 0) - titleHeight;

  return (
    <WritingContext value={zoom.pencil}>
      <BringListBackContext value={() => zoom.moveTo("fitted")}>
        <PageToolsHolder>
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
                      ? covered(across?.list, across?.page.left, toAcross, listHeight)
                      : styles.natural
                }
              >
                <View
                  style={
                    lies === "spread" && across
                      ? [styles.fill, { width: across.list.width }]
                      : styles.fill
                  }
                >
                  <DeskBeforeList value={Math.max(0, laid?.list.left ?? 0)}>{list}</DeskBeforeList>
                </View>
              </View>
            </View>
            <Animated.View
              ref={home.ref}
              style={[
                lies === "beside" ? placed(at?.page) : styles.fill,
                toEdge > 0 ? styles.overTitle : null,
                travel?.moving
                  ? {
                      opacity: travel.moving.opacity,
                      transform: [{ translateX: travel.moving.translateX }],
                      zIndex: toEdge > 0 ? styles.overTitle.zIndex : travel.moving.zIndex,
                    }
                  : null,
              ]}
              onLayout={travel?.onLayout}
            >
              {lies === "beside" && page ? (
                <PageBar
                  kind={kind}
                  where={where}
                  turning={turning}
                  width={besideFitted?.width ?? at?.pageWidth}
                  inset={Math.max(0, (aside ?? 0) - deskMargin)}
                  onWholeWidth={() => zoom.moveTo("across")}
                />
              ) : null}
              <View
                style={
                  lies === "spread"
                    ? column(across?.page, toEdge > 0 ? undefined : desk, titleHeight * toEdge)
                    : [styles.fill, lies === "beside" ? { maxHeight: desk } : null]
                }
              >
                <PageFitContext value={fitting}>
                  <PageMapContext value={map}>{children}</PageMapContext>
                </PageFitContext>
              </View>
              {lies === "spread" && toEdge < 1 ? (
                <View
                  style={[
                    column(across?.edge, nextPageHeight, 0),
                    toAcross < 1 || toEdge > 0 ? styles.clipped : null,
                  ]}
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
            </Animated.View>
            <CaptureAside aside={spread === "edge"} />
            {lies === "spread" && toEdge > 0 ? (
              <PageStrip
                name={name}
                where={where}
                back={stepBackLabel[kind][zoom.back === "edge" ? "edge" : "across"]}
                shown={toEdge}
                writing={zoom.writing}
                onBack={zoom.stepBack}
                map={map}
                onEdge={() => zoom.moveTo("edge")}
              />
            ) : null}
          </View>
        </PageToolsHolder>
      </BringListBackContext>
    </WritingContext>
  );
}

const stepBackLabel: Record<PageKind, Record<"across" | "edge", string>> = {
  notebook: {
    across: "Lay the notebook back across the width",
    edge: "Lay the notebook back edge to edge",
  },
  day: {
    across: "Lay the day's page back across the width",
    edge: "Lay the day's page back edge to edge",
  },
};

function placed(box: Box | undefined): ViewStyle {
  if (!box) return styles.away;
  return { position: "absolute", ...box };
}

function column(span: Span | undefined, maxHeight: number | undefined, up: number): ViewStyle {
  if (!span) return styles.away;
  return { position: "absolute", top: -up, bottom: 0, maxHeight, ...span };
}

function covered(
  span: Span | undefined,
  pageLeft: number | undefined,
  toAcross: number,
  height: number,
): ViewStyle {
  if (!span || pageLeft === undefined || toAcross >= 1) return styles.away;
  return {
    position: "absolute",
    top: "100%",
    height: Math.max(0, height),
    left: span.left,
    width: Math.max(0, Math.min(span.width, pageLeft - span.left)),
    ...clipped,
  };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  above: { zIndex: 1 },
  overTitle: { zIndex: 2 },
  natural: { flexShrink: 0 },
  away: { display: "none" },
  clipped,
});
