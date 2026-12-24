import { registerRootComponent } from "expo";
import { keepAppFiles } from "./app-files";
import { coloursIn } from "./design/colours";
import { loadFonts } from "./design/fonts";
import { lookOfPage } from "./design/page-look";
import { lines } from "./design/tokens";
import { addressNow } from "./frame/address";
import { NewApp } from "./new-app";
import { forgetPaperApp } from "./paper-app";
import { isDark, look } from "./settings/look";

const { location, history } = window;
const wrote = typeof history.state?.foyer === "number";
const address = addressNow(new URL(location.href), { wrote });
if (address !== location.pathname + location.search) {
  history.replaceState(history.state, "", address + location.hash);
}
const dark = isDark(look.get(), window.matchMedia("(prefers-color-scheme: dark)").matches);
lookOfPage({ colours: coloursIn(dark), dark, lines });
loadFonts();
registerRootComponent(NewApp);
keepAppFiles();
forgetPaperApp();
