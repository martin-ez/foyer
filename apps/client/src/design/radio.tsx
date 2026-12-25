import { type ReactNode, useRef } from "react";
import {
  type HostInstance,
  Pressable,
  type PressableProps,
  type StyleProp,
  View,
  type ViewStyle,
} from "react-native";
import { useOneStop } from "./one-stop";
import { turnsWithSpace } from "./views";

/** A group of `Radio`s, called `name`, of which one is picked. With a keyboard, Tab stops at it once,
 *  the arrow keys go from one to another, and Space or Enter picks. */
export function RadioGroup({
  name,
  style,
  children,
}: {
  name: string | undefined;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const group = useRef<HostInstance>(null);
  useOneStop(group);
  return (
    <View ref={group} role="radiogroup" aria-label={name} style={style}>
      {children}
    </View>
  );
}

/** One of the choices in a `RadioGroup`. */
export function Radio({
  isPicked,
  disabled = false,
  onPick,
  ...rest
}: Omit<PressableProps, "role" | "aria-checked" | "disabled" | "onPress" | "onKeyDown"> & {
  isPicked: boolean;
  disabled?: boolean;
  onPick: () => void;
}) {
  return (
    <Pressable
      {...rest}
      role="radio"
      aria-checked={isPicked}
      disabled={disabled}
      onPress={onPick}
      {...turnsWithSpace(() => disabled || onPick())}
    />
  );
}
