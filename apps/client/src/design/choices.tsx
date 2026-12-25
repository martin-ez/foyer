import { type ReactNode, type Ref, useRef } from "react";
import {
  type HostInstance,
  Pressable,
  type PressableProps,
  type Role,
  type StyleProp,
  View,
  type ViewStyle,
} from "react-native";
import { useOneStop } from "./one-stop";
import { turnsWithSpace } from "./views";

/** A group of `Choice`s, called `name`, such as tabs or the days of a month. With a keyboard, Tab
 *  stops at it once, the arrow keys go from one to another, and Space or Enter picks. */
export function ChoiceGroup({
  role,
  name,
  style,
  children,
}: {
  role: "radiogroup" | "tablist" | "listbox" | "grid";
  name?: string | undefined;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const group = useRef<HostInstance>(null);
  useOneStop(group);
  return (
    <View ref={group} role={role as Role} aria-label={name} style={style}>
      {children}
    </View>
  );
}

/** One of the choices in a `ChoiceGroup`, with the role that goes with the group's. */
export function Choice({
  role,
  isPicked,
  disabled = false,
  onPick,
  ...rest
}: Omit<PressableProps, "role" | "aria-checked" | "aria-selected" | "onPress" | "onKeyDown"> & {
  role: "radio" | "tab" | "option" | "gridcell";
  isPicked: boolean;
  disabled?: boolean;
  onPick: () => void;
  ref?: Ref<HostInstance>;
}) {
  return (
    <Pressable
      {...rest}
      role={role as Role}
      {...(role === "radio" ? { "aria-checked": isPicked } : { "aria-selected": isPicked })}
      disabled={disabled}
      onPress={onPick}
      {...turnsWithSpace(() => disabled || onPick())}
    />
  );
}
