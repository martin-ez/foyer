import "expo";
import { isNewAppAddress } from "@foyer/shared/documents";
import { LoadSkiaWeb } from "react-native-skia/lib/module/web";
import { keepAppFiles } from "./src/shell/app-files";
import { loadFirstView, openHomeAddress } from "./src/shell/first-view";

/** Starts the web app on its address's view once CanvasKit, which Skia draws with, has loaded and
 *  is marked so, and the view's files have loaded, loading fonts meanwhile. Then keeps its files
 *  for the next open. Its split bundle only loads because Expo's setup is imported first. */
export async function startWebApp() {
  openHomeAddress();
  const canvasKit = LoadSkiaWeb({ locateFile: (file) => `/${file}` });
  import("./src/design/fonts").then(({ loadViewFonts }) => loadViewFonts());
  await canvasKit;
  performance.mark("CanvasKit loaded");
  await loadFirstView();
  await import("./src/register-app");
  keepAppFiles();
}

if (isNewAppAddress(window.location.pathname)) import("./src/documents/start").then(keepAppFiles);
else startWebApp();
