import type { FieldHandwritingProps } from "./field-handwriting";

/** The web's fields take no handwriting: the field's text input, `children`, as it is. */
export function FieldHandwriting({ children }: FieldHandwritingProps) {
  return children;
}
