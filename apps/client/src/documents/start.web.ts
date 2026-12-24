import { registerRootComponent } from "expo";
import { coloursIn } from "./design/colours";
import { loadFonts } from "./design/fonts";
import { lookOfPage } from "./design/page-look";
import { lines } from "./design/tokens";
import { NewApp } from "./new-app";
import { isDark, look } from "./settings/look";

const dark = isDark(look.get(), window.matchMedia("(prefers-color-scheme: dark)").matches);
lookOfPage({ colours: coloursIn(dark), dark, lines });
document
  .querySelector<HTMLMetaElement>('meta[name="viewport"]')
  ?.setAttribute("content", "width=device-width, initial-scale=1, viewport-fit=cover");
loadFonts();
registerRootComponent(NewApp);
