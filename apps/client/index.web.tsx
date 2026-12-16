import "expo";
import { LoadSkiaWeb } from "react-native-skia/lib/module/web";
import { keepAppFiles } from "./src/shell/app-files";

/** Starts the web app once CanvasKit, which Skia draws with, has loaded and is marked so, then
 *  keeps its files on the device for the next open. The app comes in a split bundle, which only
 *  loads because Expo's setup is imported first. */
export async function startWebApp() {
  await LoadSkiaWeb({ locateFile: (file) => `/${file}` });
  performance.mark("CanvasKit loaded");
  await import("./src/register-app");
  keepAppFiles();
}

startWebApp();
