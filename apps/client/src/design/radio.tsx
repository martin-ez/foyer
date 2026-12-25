import type { ComponentProps } from "react";
import { Choice, ChoiceGroup } from "./choices";

/** A group of `Radio`s, called `name`, of which one is picked. */
export function RadioGroup(props: Omit<ComponentProps<typeof ChoiceGroup>, "role">) {
  return <ChoiceGroup role="radiogroup" {...props} />;
}

/** One of the choices in a `RadioGroup`. */
export function Radio(props: Omit<ComponentProps<typeof Choice>, "role">) {
  return <Choice role="radio" {...props} />;
}
