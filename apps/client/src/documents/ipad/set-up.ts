import { getRandomValues } from "expo-crypto";
import { provideRandomValues } from "../../random-values";
import { completeElements } from "./elements";
import { provideLocalStorage } from "./local-storage";
import { completePointerEvents } from "./pointers";

provideRandomValues(getRandomValues);
provideLocalStorage();
completeElements();
completePointerEvents();
