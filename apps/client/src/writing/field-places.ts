import { insideItsPlace } from "../design/field-over";
import { usesMouse } from "./desk";

const writes = "data-writes";

let waiting: HTMLElement | null = null;

/** Puts a field in `place`, and gives what takes it away. */
export function putFieldIn(place: HTMLElement): () => void {
  place.append(newField());
  return () => {
    const field = fieldIn(place);
    if (field && field === fieldInUse() && canGoAlong()) letWait(field);
    else field?.remove();
  };
}

/** The field that's in `place` now. */
export function fieldIn(place: HTMLElement | null): HTMLTextAreaElement | null {
  const field = place?.firstElementChild ?? null;
  return isField(field) ? field : null;
}

/** Whether this is one of the fields that change the words of rows and titles. */
export function isField(element: unknown): element is HTMLTextAreaElement {
  return element instanceof HTMLTextAreaElement && element.hasAttribute(writes);
}

/** Has a field say what the words in its place do. */
export function sayIn(field: HTMLTextAreaElement, { words, label }: Says) {
  if (field.value !== words) field.value = words;
  field.setAttribute("aria-label", label);
}

/** Brings the field someone types in to `place`, in exchange for the one there. Android starts its
 *  keyboard over for another field, and loses what's typed meanwhile. */
export function bringFieldTo(place: HTMLElement) {
  const [inUse, other] = [fieldInUse(), fieldIn(place)];
  const from = inUse?.parentElement;
  if (!inUse || !other || !from || inUse === other || !canGoAlong()) return;
  const [here, there] = [saidIn(other), saidIn(inUse)];
  place.moveBefore(inUse, null);
  sayIn(inUse, here);
  if (from === waiting) return other.remove();
  from.append(other);
  sayIn(other, there);
}

type Says = { words: string; label: string };

function saidIn(field: HTMLTextAreaElement): Says {
  return { words: field.value, label: field.getAttribute("aria-label") ?? "" };
}

function fieldInUse(): HTMLTextAreaElement | null {
  return isField(document.activeElement) ? document.activeElement : null;
}

function canGoAlong(): boolean {
  return !usesMouse() && "moveBefore" in Element.prototype;
}

function letWait(field: HTMLTextAreaElement) {
  waiting ??= document.body.appendChild(newWaitingPlace());
  waiting.moveBefore(field, null);
  queueMicrotask(() => {
    if (field.parentElement === waiting) field.remove();
  });
}

function newWaitingPlace(): HTMLElement {
  const place = document.createElement("div");
  Object.assign(place.style, { position: "fixed", top: "0", left: "0", clipPath: "inset(50%)" });
  return place;
}

function newField(): HTMLTextAreaElement {
  const field = document.createElement("textarea");
  field.setAttribute(writes, "");
  field.rows = 1;
  field.spellcheck = true;
  field.autocapitalize = "sentences";
  field.enterKeyHint = "enter";
  Object.assign(field.style, insideItsPlace);
  return field;
}
