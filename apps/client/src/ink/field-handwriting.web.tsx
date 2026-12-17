import type { FieldHandwritingProps } from "./field-handwriting";

/** Whether the Pencil's handwriting turns into typed text in fields: never on the web. */
export const takesHandwriting = false;

/** The web's fields take no handwriting: the field's text input, `children`, as it is. */
export function FieldHandwriting({ children }: FieldHandwritingProps) {
  return children;
}
