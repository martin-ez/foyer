import type { PictureName } from "../design/pictures";
import type { LineKey } from "./line-keys";
import { isHeading, type LineKind } from "./lines";

/** A kind of line as a menu offers it: its name, the mark before it, and the Markdown that starts a
 *  line of it. */
export type KindChoice = {
  readonly kind: LineKind;
  readonly name: string;
  readonly mark: string;
  readonly start: string;
};

/** Something a place offers in its menu of kinds besides the kinds, such as sticking something on
 *  a page, with the picture before its name, the key that does the same, said after it, and what
 *  it does. */
export type LineExtra = {
  readonly name: string;
  readonly picture: PictureName;
  readonly shortcut?: { readonly key: LineKey; readonly said: string };
  act(): void;
};

/** One choice in a menu of kinds: a kind of line, or something the place offers. */
export type LineChoice = { readonly kind: KindChoice } | { readonly extra: LineExtra };

const kindChoices: readonly KindChoice[] = [
  { kind: "paragraph", name: "Text", mark: "Aa", start: "" },
  { kind: "heading1", name: "Heading 1", mark: "H1", start: "#" },
  { kind: "heading2", name: "Heading 2", mark: "H2", start: "##" },
  { kind: "heading3", name: "Heading 3", mark: "H3", start: "###" },
  { kind: "task", name: "Task", mark: "○", start: "[ ]" },
  { kind: "bulleted", name: "Bulleted list", mark: "•", start: "-" },
  { kind: "numbered", name: "Numbered list", mark: "1.", start: "1." },
];

/** The kinds a place takes, in the order menus list them, as choices. */
export function kindsOf(kinds: readonly LineKind[]): readonly KindChoice[] {
  return kindChoices.filter(({ kind }) => kinds.includes(kind));
}

/** What a kind of line is called, as menus and the strip over the keyboard name it. */
export function kindName(kind: LineKind): string {
  return kindChoices.find((choice) => choice.kind === kind)?.name ?? "Text";
}

/** The menu's choices: the kinds a place takes, then what it offers besides, keeping those that
 *  `query` asks for. A query asks for a choice when a word of its name starts with it, or its mark
 *  or Markdown does, whatever their case; an empty one asks for every choice. */
export function choicesFor(
  kinds: readonly LineKind[],
  extras: readonly LineExtra[],
  query = "",
): readonly LineChoice[] {
  const asked = query.trim().toLowerCase();
  const choices: LineChoice[] = [
    ...kindsOf(kinds).map((kind) => ({ kind })),
    ...extras.map((extra) => ({ extra })),
  ];
  if (asked === "") return choices;
  return choices.filter((choice) => {
    const name = ("kind" in choice ? choice.kind.name : choice.extra.name).toLowerCase();
    const marks = "kind" in choice ? [choice.kind.mark, choice.kind.start] : [];
    return (
      name.startsWith(asked) ||
      name.split(/\s+/).some((word) => word.startsWith(asked)) ||
      marks.some((mark) => mark !== "" && mark.toLowerCase().startsWith(asked))
    );
  });
}

/** What's typed after the / that opens the menu of kinds on a line, or null when the line isn't a /
 *  and what's typed after it. */
export function slashQuery(text: string): string | null {
  return /^\/[^\n]*$/.test(text) ? text.slice(1) : null;
}

const steps: readonly LineKind[] = ["paragraph", "heading1", "heading2", "heading3"];

/** The kind the strip over the keyboard turns a line of `kind` into next: text, then each heading
 *  smaller, then text again, among the kinds a place takes. Any other kind turns into text. */
export function nextKind(kind: LineKind, kinds: readonly LineKind[]): LineKind {
  const taken = steps.filter((step) => kinds.includes(step));
  const at = taken.indexOf(kind);
  if (at < 0 || !(kind === "paragraph" || isHeading(kind))) return taken[0] ?? kind;
  return taken[(at + 1) % taken.length] ?? kind;
}
