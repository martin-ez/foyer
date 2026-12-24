import { type HostInstance, StyleSheet } from "react-native";
import { type MoveStart, moveViews } from "../../../modules/documents";
import { scrollerAround } from "../frame/scroller";
import {
  framesOf,
  isFromCorner,
  nameInReactNative,
  unsetInReactNative,
  valueInReactNative,
} from "./written-styles";

type Styles = Record<string, unknown>;

type OnIpad = HTMLElement &
  HostInstance & { scrollTo?: (to: { y: number; animated: boolean }) => void };

/** Gives the views of the iPad what a browser's elements do that React Native's leave out, so that
 *  what moves, measures and listens to a page is the same code in both: writing styles on them,
 *  running keyframes, listening to their events, scrolling them and to them, following their size
 *  and finding the one around another by its data or its role. */
export function completeElements(): void {
  const prototype = HTMLElement.prototype;
  const native = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop");
  const scrollTop = (element: OnIpad): number => scrolledTo(element) ?? native?.get?.call(element);
  Object.defineProperties(prototype, {
    ...Object.getOwnPropertyDescriptors(Listens),
    style: { configurable: true, get: styleOf },
    animate: { configurable: true, value: animate },
    scrollIntoView: { configurable: true, value: scrollIntoView },
    scrollTop: {
      configurable: true,
      get(this: OnIpad) {
        return scrollTop(this);
      },
      set(this: OnIpad, to: number) {
        const y = Math.max(0, Math.min(to, this.scrollHeight - this.clientHeight));
        if (y === scrollTop(this)) return;
        scrolled.set(this, { y, at: performance.now() });
        this.scrollTo?.({ y, animated: false });
      },
    },
    scrollBy: {
      configurable: true,
      value(this: OnIpad, { top = 0, behavior }: ScrollToOptions) {
        this.scrollTo?.({ y: scrollTop(this) + top, animated: behavior === "smooth" });
      },
    },
    closest: { configurable: true, value: closest },
    getAttribute: { configurable: true, value: attributeOf },
  });
  globalThis.ResizeObserver ??= SizeFollower;
}

const nativeKnowsAfter = 100;

const scrolled = new WeakMap<HTMLElement, { y: number; at: number }>();

function scrolledTo(element: HTMLElement): number | null {
  const last = scrolled.get(element);
  return last && performance.now() - last.at < nativeKnowsAfter ? last.y : null;
}

function closest(this: Element, selector: string): Element | null {
  const wanted = [...selector.matchAll(/\[([\w-]+)(?:=([\w-]+))?\]/g)];
  for (let at: Element | null = this; at; at = at.parentElement) {
    for (const [, name = "", value] of wanted) {
      const has = attributeOf.call(at, name);
      if (has !== null && (value === undefined || value === has)) return at;
    }
  }
  return null;
}

function attributeOf(this: Element, name: string): string | null {
  const props = propsOf(this);
  const ofData = /^data-(.+)/.exec(name)?.[1];
  const value = ofData ? props.dataSet?.[nameInReactNative(ofData)] : props[name];
  return typeof value === "string" ? value : null;
}

function scrollIntoView(this: HTMLElement): void {
  const scroller = scrollerAround(this);
  const [own, shown] = [this.getBoundingClientRect(), scroller.getBoundingClientRect()];
  const above = own.top - shown.top;
  const below = own.bottom - shown.bottom;
  if (above < 0) scroller.scrollTop += above;
  else if (below > 0) scroller.scrollTop += Math.min(above, below);
}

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
    const now = value === "" ? stylesOf(this.#element)[own] : valueInReactNative(own, value);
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
  const duration = Number(options.duration);
  const origin = this.style.transformOrigin || stylesOf(this).transformOrigin;
  inTurn();
  starts.set(key, {
    key,
    view: tagOf(this),
    duration,
    ...framesOf(keyframes, duration),
    fromCorner: isFromCorner({ transformOrigin: origin }),
  });
  const cancel = () => {
    if (starts.delete(key)) return;
    inTurn();
    stops.push(key);
  };
  if (options.fill !== "forwards") setTimeout(cancel, duration);
  return { cancel };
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

type Props = Record<string, unknown> & { style?: Styles; dataSet?: Record<string, unknown> };

type Drawn = {
  __nativeTag: number;
  __internalInstanceHandle?: {
    stateNode?: { canonical?: { currentProps?: Props } };
  };
};

/** The number React Native knows a view by. */
export function tagOf(element: object): number {
  return (element as Drawn).__nativeTag;
}

/** The styles a view was drawn with, before any that were written on it. */
export function stylesOf(element: object): Styles {
  return (StyleSheet.flatten(propsOf(element).style) ?? {}) as Styles;
}

function propsOf(element: object): Props {
  const handle = (element as Drawn).__internalInstanceHandle;
  return handle?.stateNode?.canonical?.currentProps ?? {};
}
