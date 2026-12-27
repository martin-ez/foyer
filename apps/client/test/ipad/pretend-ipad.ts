import type { MadePicture, ViewCopy, WordsSet } from "../../modules/documents";

type Copied = Omit<ViewCopy, "into">;

/** What an iPad would show, feel like and hold, in place of the code that only runs on one. */
export const iPad = {
  holdsTouches: false,
  holdsScreen: false,
  /** How many light taps the finger felt. */
  taps: 0,
  /** What the views for copies show, by their tags. */
  copies: new Map<number, Copied>(),
  /** The photos someone picked, or what making each a picture comes to, or will. */
  photos: new Map<string, Making | Promise<Making>>(),
  /** What VoiceOver was asked to say. */
  said: [] as string[],
  /** Puts the iPad on a network, or takes it off all of them. */
  setOnline: (_: boolean) => {},
};

type Making = MadePicture | "inCloud" | null;

/** A view as React Native has it, with a tag and props. The iPad only draws it as a view of its own,
 *  one of those in `drawn`, once something asked for that. */
export class PretendView extends EventTarget {
  static #tags = 0;
  static readonly drawn = new Set<number>();
  readonly __nativeTag = ++PretendView.#tags;
  readonly children: PretendView[];
  parentElement: PretendView | null = null;
  offsetTop = 0;
  offsetWidth = 0;
  textContent = "";
  top = 0;
  readonly #props: Record<string, unknown>;

  constructor(props: Record<string, unknown> = {}, children: PretendView[] = []) {
    super();
    this.#props = props;
    this.children = children;
    for (const child of children) child.parentElement = this;
  }

  get __internalInstanceHandle() {
    return { stateNode: { canonical: { currentProps: this.#props } } };
  }

  get firstElementChild(): PretendView | null {
    return this.children[0] ?? null;
  }

  contains(other: unknown): boolean {
    return other === this || this.children.some((child) => child.contains(other));
  }

  getBoundingClientRect() {
    return { top: this.top };
  }

  setNativeProps({ collapsable }: { collapsable?: boolean }) {
    if (collapsable === false) queueMicrotask(() => PretendView.drawn.add(this.__nativeTag));
  }
}

/** The view as the app's own code takes it. */
export function asElement(view: PretendView): HTMLElement {
  return view as unknown as HTMLElement;
}

const letterWide = 0.5;

/** In place of the package `expo`. */
export const expo = {
  requireNativeModule: () => ({
    holdTouches: (hold: boolean) => {
      iPad.holdsTouches = hold;
    },
    holdScreen: () => {
      iPad.holdsScreen = true;
    },
    showScreen: () => {
      iPad.holdsScreen = false;
    },
    copyViews: (copies: (ViewCopy | Pick<ViewCopy, "into">)[]) => {
      for (const { into, ...copy } of copies) {
        if (!("of" in copy)) iPad.copies.delete(into);
        else if (PretendView.drawn.has(copy.of)) iPad.copies.set(into, copy);
      }
    },
    widthsOfLines: (words: string, { size, spacing }: WordsSet, within: number) => {
      const wide = (line: string) => line.length * (size * letterWide + spacing);
      const lines = [""];
      for (const word of words.split(" ")) {
        const longer = [lines.at(-1), word].filter(Boolean).join(" ");
        if (wide(longer) <= within) lines[lines.length - 1] = longer;
        else lines.push(word);
      }
      return lines.map(wide);
    },
    makePicture: async (key: string) => iPad.photos.get(key) ?? null,
  }),
  requireNativeView: () => () => null,
};

/** In place of the package `expo-haptics`. */
export const haptics = {
  ImpactFeedbackStyle: { Light: "light" },
  impactAsync: async () => {
    iPad.taps += 1;
  },
};

/** In place of the package `expo-network`. */
export const network = {
  addNetworkStateListener: (told: (state: { isConnected: boolean }) => void) => {
    iPad.setOnline = (isConnected) => told({ isConnected });
  },
};

/** In place of the package `react-native`. */
export const reactNative = {
  AccessibilityInfo: {
    isReduceMotionEnabled: async () => false,
    addEventListener: () => {},
    announceForAccessibilityWithOptions: (words: string) => {
      iPad.said.push(words);
    },
  },
  Dimensions: { get: () => ({ width: 834, height: 1210 }) },
  StyleSheet: {
    absoluteFill: {},
    create: <Styles>(styles: Styles) => styles,
    flatten: (styles: unknown) => Object.assign({}, ...[styles].flat(3)),
  },
};
