import { type ComponentType, createElement, type ReactNode } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";

type Props = { style?: StyleProp<ViewStyle>; children?: ReactNode };

/** Only holds the views in it: Android phones go without a keyboard's shortcuts. */
export const KeysView: ComponentType<Props> = ({ style, children }) =>
  createElement(View, { style }, children);

/** Nothing: Android lays no controls over the app's window. */
export const WindowControlsView: ComponentType<Props> = () => null;
