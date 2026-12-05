import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useViewFonts } from "../design/fonts";
import { colours } from "../design/tokens";

export default function RootLayout() {
  const fontsReady = useViewFonts();
  if (!fontsReady) return null;
  return (
    <>
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colours.surface } }}
      />
      <StatusBar style="dark" />
    </>
  );
}
