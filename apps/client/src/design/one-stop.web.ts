import { type RefObject, useLayoutEffect } from "react";
import type { HostInstance } from "react-native";
import { choiceBeside } from "./choice-beside";
import { elementOf } from "./moved-view";

const choices = ["radio", "tab", "option", "gridcell", "button"]
  .map((role) => `[role="${role}"]:not([aria-disabled="true"])`)
  .join();

const stops = ['[aria-checked="true"], [aria-selected="true"]', '[aria-current="date"]', "*"];

/** Makes the choices in `group`, and any button among them, one stop for Tab: the one that has the
 *  focus, or else the picked one, or else today, or else the first. The arrow keys go from one to
 *  another. */
export function useOneStop(group: RefObject<HostInstance | null>) {
  useLayoutEffect(
    () => (group.current ? keepOneStop(elementOf(group.current)) : undefined),
    [group],
  );
}

function keepOneStop(group: HTMLElement): () => void {
  const all = () => [...group.querySelectorAll<HTMLElement>(choices)];
  const settle = () => {
    const each = all();
    const stop =
      each.find((choice) => choice === document.activeElement) ??
      stops.map((kind) => each.find((choice) => choice.matches(kind))).find(Boolean);
    for (const choice of each) {
      const tabIndex = choice === stop ? 0 : -1;
      if (choice.tabIndex !== tabIndex) choice.tabIndex = tabIndex;
    }
  };
  const press = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const each = all();
    const lefts = each.map((choice) => choice.getBoundingClientRect().left);
    const from = each.indexOf(event.target as HTMLElement);
    const to = choiceBeside(lefts, from, event.key);
    if (to === null) return;
    event.preventDefault();
    each[to]?.focus();
  };
  settle();
  const changed = new MutationObserver(settle);
  changed.observe(group, {
    childList: true,
    subtree: true,
    attributeFilter: ["aria-checked", "aria-selected", "aria-current", "aria-disabled"],
  });
  group.addEventListener("focusin", settle);
  group.addEventListener("focusout", settle);
  group.addEventListener("keydown", press);
  return () => {
    changed.disconnect();
    group.removeEventListener("focusin", settle);
    group.removeEventListener("focusout", settle);
    group.removeEventListener("keydown", press);
  };
}
