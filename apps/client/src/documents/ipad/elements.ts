import { type HostInstance, StyleSheet } from "react-native";
import { type MoveStart, moveViews } from "../../../modules/documents";
import {
  isFromCorner,
  nameInReactNative,
  placeOf,
  unsetInReactNative,
  valueInReactNative,
} from "./written-styles";

type Styles = Record<string, unknown>;

type OnIpad = HTMLElement & HostInstance & { scrollTo?: (to: { y: number }) => void };

/** Gives the views of the iPad what a browser's elements do that React Native's leave out, so that
 *  what moves, measures and listens to a page is the same code in both: writing styles on them,
 *  running keyframes, listening to their events, scrolling them and following their size. */
export function completeElements(): void {
  const prototype = HTMLElement.prototype;
  const scrollTop = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop");
  Object.defineProperties(prototype, {
    ...Object.getOwnPropertyDescriptors(Listens),
    style: { configurable: true, get: styleOf },
    animate: { configurable: true, value: animate },
    scrollTop: {
      configurable: true,
      get: scrollTop?.get,
      set(this: OnIpad, y: number) {
        this.scrollTo?.({ y, ...atOnce });
      },
    },
  });
  globalThis.ResizeObserver ??= SizeFollower;
}

const atOnce = { animated: false };

const { addEventListener, removeEventListener, dispatchEvent } = EventTarget.prototype;
const Listens = { addEventListener, removeEventListener, dispatchEvent };

const written = new WeakMap<HTMLElement, CSSStyleDeclaration>();

function styleOf(this: OnIpad): CSSStyleDeclaration {
  const known = written.get(this);
  if (known) return known;
  const style = new Proxy(new WrittenStyle(this), {
    get: (on, name: string) => (name in on ? on[name as "setProperty"] : on.getPropertyValue(name)),
    set: (on, name: string, value: string) => {
      on.setProperty(name, value);
      return true;
    },
  }) as unknown as CSSStyleDeclaration;
  written.set(this, style);
  return style;
}

class WrittenStyle {
  readonly #element: OnIpad;
  readonly #values = new Map<string, string>();

  constructor(element: OnIpad) {
    this.#element = element;
    this.setProperty = this.setProperty.bind(this);
    this.getPropertyValue = this.getPropertyValue.bind(this);
    this.removeProperty = this.removeProperty.bind(this);
  }

  getPropertyValue(name: string): string {
    return this.#values.get(nameInReactNative(name)) ?? "";
  }

  removeProperty(name: string): void {
    this.setProperty(name, "");
  }

  setProperty(name: string, value: string): void {
    const own = nameInReactNative(name);
    if (value === this.getPropertyValue(own)) return;
    if (value === "") this.#values.delete(own);
    else this.#values.set(own, value);
    const now = value === "" ? ownStyles(this.#element)[own] : valueInReactNative(own, value);
    this.#element.setNativeProps({
      collapsable: false,
      style: { [own]: now ?? unsetInReactNative(own) },
    });
  }
}

let moves = 0;
let starts = new Map<string, MoveStart>();
let stops: string[] = [];

function animate(this: OnIpad, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
  moves += 1;
  const key = String(moves);
  const isPlaced = keyframes[0]?.transform !== undefined;
  const isShown = keyframes[0]?.opacity !== undefined;
  const origin = this.style.transformOrigin || ownStyles(this).transformOrigin;
  inTurn();
  starts.set(key, {
    key,
    view: tagOf(this),
    duration: Number(options.duration),
    places: isPlaced ? keyframes.flatMap(({ transform }) => placeOf(String(transform))) : [],
    shows: isShown ? keyframes.map(({ opacity }) => Number(opacity)) : [],
    fromCorner: isFromCorner({ transformOrigin: origin }),
  });
  return {
    cancel: () => {
      if (starts.delete(key)) return;
      inTurn();
      stops.push(key);
    },
  };
}

function inTurn() {
  if (starts.size > 0 || stops.length > 0) return;
  setTimeout(() => {
    const [now, done] = [[...starts.values()], stops];
    starts = new Map();
    stops = [];
    if (now.length > 0 || done.length > 0) moveViews(now, done);
  });
}

class SizeFollower {
  readonly #changed: () => void;
  readonly #followed = new Set<OnIpad>();

  constructor(changed: ResizeObserverCallback) {
    this.#changed = () => changed([], this);
  }

  observe(element: Element): void {
    const followed = element as OnIpad;
    this.#followed.add(followed);
    followed.setNativeProps({ collapsable: false, onLayout: true });
    followed.addEventListener("layout", this.#changed);
    setTimeout(() => this.#followed.has(followed) && this.#changed());
  }

  unobserve(element: Element): void {
    const followed = element as OnIpad;
    this.#followed.delete(followed);
    followed.removeEventListener("layout", this.#changed);
  }

  disconnect(): void {
    for (const each of this.#followed) this.unobserve(each);
  }
}

type Drawn = {
  __nativeTag: number;
  __internalInstanceHandle?: {
    stateNode?: { canonical?: { currentProps?: { style?: Styles } } };
  };
};

/** The number React Native knows a view by. */
export function tagOf(element: object): number {
  return (element as Drawn).__nativeTag;
}

function ownStyles(element: OnIpad): Styles {
  const handle = (element as unknown as Drawn).__internalInstanceHandle;
  return StyleSheet.flatten(handle?.stateNode?.canonical?.currentProps?.style ?? {}) as Styles;
}
