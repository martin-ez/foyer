import "expo";
import { LoadSkiaWeb } from "react-native-skia/lib/module/web";
import { keepAppFiles } from "./src/shell/app-files";
import { loadFirstView, openHomeAddress } from "./src/shell/first-view";
import { keptUsualApp } from "./src/switch/kept-usual-app";
import { whichApp } from "./src/switch/which-app";

/** Opens the app the household uses at the browser's address, then finds out whether that has
 *  changed since. Its split bundles only load because Expo's setup is imported first. */
export async function openFoyer() {
  const { location, history } = window;
  const kept = keptUsualApp.read();
  const { app, address, isUsual } = await whichApp(new URL(location.href), {
    kept,
    ask: async () => {
      loadCanvasKit();
      const { askUsualApp } = await import("./src/switch/ask-usual-app");
      return askUsualApp();
    },
  });
  if (address !== location.pathname + location.search) {
    history.replaceState(history.state, "", address + location.hash);
  }
  await (app === "new" ? startNewApp(isUsual) : startTodaysApp());
}

async function startNewApp(isUsual: boolean) {
  await import("./src/documents/start");
  keepAppFiles();
  const { followInNewApp } = await import("./src/switch/in-new-app");
  followInNewApp({ isUsual });
}

/** Starts today's app on its address's view once CanvasKit, which Skia draws with, has loaded and
 *  is marked so, and the view's files have loaded, loading fonts meanwhile. Then keeps its files
 *  for the next open. */
async function startTodaysApp() {
  openHomeAddress();
  const canvasKit = loadCanvasKit();
  import("./src/design/fonts").then(({ loadViewFonts }) => loadViewFonts());
  await canvasKit;
  performance.mark("CanvasKit loaded");
  await loadFirstView();
  await import("./src/register-app");
  keepAppFiles();
  const { followInTodaysApp } = await import("./src/switch/in-todays-app");
  followInTodaysApp();
}

function loadCanvasKit(): Promise<void> {
  return LoadSkiaWeb({ locateFile: (file) => `/${file}` });
}

openFoyer();
