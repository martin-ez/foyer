import { Skia, type SkTypeface, type SkTypefaceFontProvider, useTypeface } from "react-native-skia";
import { emojiFace as emoji, pageTextFaces } from "../design/fonts";
import { families, pageText } from "../design/tokens";

const { regular, italic, bold, boldItalic } = pageTextFaces;

const loaded: { text?: SkTypeface[]; emoji?: SkTypeface } = {};
const providers: { text?: SkTypefaceFontProvider; withEmoji?: SkTypefaceFontProvider } = {};

/** The fonts typed text is drawn in, once they've loaded, or null until then. The emoji font, about
 *  5 MB, only loads once some text needs it, and stays loaded after. */
export function useTextFonts(withEmoji: boolean): SkTypefaceFontProvider | null {
  const needText = loaded.text === undefined;
  const text = [
    useTypeface(needText ? regular : null),
    useTypeface(needText ? italic : null),
    useTypeface(needText ? bold : null),
    useTypeface(needText ? boldItalic : null),
  ];
  if (needText && text.every((face) => face !== null)) loaded.text = text as SkTypeface[];
  const emojiFace = useTypeface(withEmoji && loaded.emoji === undefined ? emoji : null);
  if (emojiFace && loaded.emoji === undefined) loaded.emoji = emojiFace;

  return loadedTextFonts(withEmoji);
}

/** The fonts typed text is drawn in, with emoji if `withEmoji` and they've loaded too, once a page
 *  has loaded them, or null until then. */
export function loadedTextFonts(withEmoji: boolean): SkTypefaceFontProvider | null {
  return fontsFor(withEmoji && loaded.emoji !== undefined);
}

function fontsFor(withEmoji: boolean): SkTypefaceFontProvider | null {
  const { text, emoji: emojiFace } = loaded;
  if (!text) return null;
  const which = withEmoji ? "withEmoji" : "text";
  const made = providers[which];
  if (made) return made;
  const fonts = Skia.TypefaceFontProvider.Make();
  for (const face of text) fonts.registerFont(face, families.typed);
  if (withEmoji && emojiFace) fonts.registerFont(emojiFace, pageText.emojiFamily);
  providers[which] = fonts;
  return fonts;
}
