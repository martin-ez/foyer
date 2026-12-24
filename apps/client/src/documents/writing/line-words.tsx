import { itemsLinkedIn } from "@foyer/shared/documents";
import { Pressable, StyleSheet, View } from "react-native";
import type { TextKind } from "../design/tokens";
import { tappedThrough } from "../design/views";
import { useStore } from "../frame/store";
import { useHousehold, useView } from "../household/household-context";
import type { Writer } from "../sync/sync";
import { useClickOnLinks, useTapOnWords } from "./clicks";
import type { At } from "./editor";
import { useEditor, useOn, useTyped } from "./editor-context";
import type { RowViews } from "./row-place";
import { TypingField, typesWhereTapped } from "./typing-field";
import { type NameOf, piecesOf, shownCaret, shownIn } from "./words";
import { type OtherCaret, WrittenWords } from "./written-words";

/** The words of a line as they are now, with what's being typed in it here or elsewhere, and what
 *  makes a view start typing in it where it's tapped. */
export function useLineWords(at: At, stored: string, writer: Writer | null, parts: RowViews) {
  const { id } = at;
  const editor = useEditor();
  const clickedLinks = useClickOnLinks(at);
  const tapOnWords = useTapOnWords(at, parts);
  const household = useHousehold();
  const on = useOn(at);
  const typedHere = useTyped(id);
  const isOnline = useStore(household.connection.online);
  const nameOf = useNamesIn(stored);
  const canWrite = (writer === null || on !== null) && (isOnline || editor.canWrite(id));
  const typed = on ? null : (writer?.typed ?? null);
  const text = typedHere ?? typed?.text ?? stored;
  const pieces = on ? editor.piecesOn(on) : piecesOf(text, nameOf);
  const words = shownIn(pieces);
  const caret: OtherCaret | null =
    typed && writer
      ? {
          at: shownCaret(typed.text, typed.caret, nameOf),
          pen: household.penOf(writer.memberId),
        }
      : null;
  const tapped = (event: MouseEvent) => {
    if (on) clickedLinks(event, pieces);
    else tapOnWords(event, words.length);
  };
  const startsWhereTapped = canWrite ? typesWhereTapped(tapped) : {};
  return { on, pieces, words, caret, canWrite, startsWhereTapped };
}

/** The words of a line, and the field over them that changes them. */
export function LineWords({
  at,
  now: { on, pieces, words, caret, canWrite },
  parts,
  kind,
  hint,
  label,
}: {
  at: At;
  now: ReturnType<typeof useLineWords>;
  parts: RowViews;
  kind: TextKind;
  hint: string;
  label: string;
}) {
  const editor = useEditor();
  const linksOpen = on === null;
  const hasLinks = linksOpen && pieces.some(({ whole }) => whole);
  const isRead = !canWrite || hasLinks;
  return (
    <>
      <View
        ref={parts.name}
        aria-hidden={!isRead || undefined}
        style={[styles.drawn, tappedThrough(hasLinks)]}
      >
        <WrittenWords
          row={at.id}
          pieces={pieces}
          kind={kind}
          hint={hint}
          caret={caret}
          linksOpen={linksOpen}
        />
      </View>
      {canWrite ? (
        <TypingField at={at} shown={words} kind={kind} label={label} />
      ) : (
        <Pressable
          aria-label="Why this can’t change now"
          role="button"
          onPress={() => editor.sayWhyNot(at.id)}
          style={StyleSheet.absoluteFill}
        />
      )}
    </>
  );
}

/** What names the items a text links to, following them as they change. */
export function useNamesIn(text: string): NameOf {
  const { nameOf } = useEditor();
  useView(() => itemsLinkedIn(text).map(nameOf));
  return nameOf;
}

const styles = StyleSheet.create({ drawn: { zIndex: 1 } });
