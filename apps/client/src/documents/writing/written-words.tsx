import { linkedItem } from "@foyer/shared/documents";
import { Fragment, type ReactNode } from "react";
import { Text } from "react-native";
import { CaretOfOther } from "../design/caret-of-other";
import type { Pen } from "../design/colours";
import { useDesign } from "../design/design";
import type { TextKind } from "../design/tokens";
import { styleOfRun } from "../design/typed";
import { Words } from "../design/words";
import { PageLink } from "../frame/page-link";
import { useView } from "../household/household-context";
import { hueOf } from "../household/item-facts";
import type { Piece } from "./words";

/** Someone else's caret, by where it is in the words that show and the colour of their pen. */
export type OtherCaret = { at: number; pen: Pen };

/** The words of a line in their styles, with the caret of someone else who's writing there. Their
 *  links open what they lead to, unless someone types there: `linksOpen` says which. One to
 *  something that was deleted, or that the person can't see, is only grey words. */
export function WrittenWords({
  row,
  pieces,
  kind,
  hint = "",
  caret,
  linksOpen,
}: {
  /** The row they're on, for the page a link opens to come back to. */
  row?: string;
  pieces: readonly Piece[];
  kind: TextKind;
  /** What it says while there are no words. */
  hint?: string;
  caret?: OtherCaret | null;
  linksOpen: boolean;
}) {
  let at = 0;
  const drawn: ReactNode[] = pieces.map((piece, index) => {
    const from = at;
    at += piece.shown.length;
    const cut = caret && caret.at >= from && caret.at < at ? caret.at - from : null;
    const words =
      cut === null || !caret ? (
        piece.shown
      ) : (
        <>
          {piece.shown.slice(0, cut)}
          <Caret pen={caret.pen} kind={kind} />
          {piece.shown.slice(cut)}
        </>
      );
    const item = piece.whole ? linkedItem(piece.marks.at(-1) ?? "") : null;
    // biome-ignore-start lint/suspicious/noArrayIndexKey: a stretch of words is only its place.
    return item ? (
      <ItemLink key={index} id={item} row={row} opens={linksOpen}>
        {words}
      </ItemLink>
    ) : piece.bold || piece.italic ? (
      <Text key={index} style={styleOfRun(piece)}>
        {words}
      </Text>
    ) : (
      <Fragment key={index}>{words}</Fragment>
    );
    // biome-ignore-end lint/suspicious/noArrayIndexKey: a stretch of words is only its place.
  });
  return (
    <Words kind={kind}>
      {drawn}
      {at === 0 && hint ? (
        <Words kind={kind} tone="faint">
          {hint}
        </Words>
      ) : null}
      {caret && caret.at >= at ? <Caret pen={caret.pen} kind={kind} /> : null}
      {"\u200B"}
    </Words>
  );
}

function ItemLink({
  id,
  row,
  opens,
  children,
}: {
  id: string;
  row: string | undefined;
  opens: boolean;
  children: ReactNode;
}) {
  const { colours } = useDesign();
  const hue = useView((view) => {
    const item = view.item(id);
    return item ? hueOf(view, item.spaceId) : null;
  });
  if (!hue) return <Text style={{ color: colours.label }}>{children}</Text>;
  return (
    <PageLink id={id} row={row} hue={hue} opens={opens}>
      {children}
    </PageLink>
  );
}

function Caret({ pen, kind }: { pen: Pen; kind: TextKind }) {
  const { colours } = useDesign();
  return <CaretOfOther colour={colours.pens[pen]} kind={kind} />;
}
