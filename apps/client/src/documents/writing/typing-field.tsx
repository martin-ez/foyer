import type { HostInstance } from "react-native";
import type { TextKind } from "../design/tokens";
import type { At } from "./editor";

/** Keeps the fields in a view from taking touches while nobody types. The iPad has no fields yet. */
export function useFieldsAtRest(_: { current: HostInstance | null }) {}

/** The field that changes the words of a row or a title. The iPad has none yet: it only shows
 *  them. */
export function TypingField(_: { at: At; shown: string; kind: TextKind; label: string }) {
  return null;
}
