import "./ipad/set-up";
import { registerRootComponent } from "expo";
import { loadFonts } from "./design/fonts";
import { WholeApp } from "./ipad/whole-app";
import { forgetPaperApp } from "./paper-app";

loadFonts();
registerRootComponent(WholeApp);
forgetPaperApp();
