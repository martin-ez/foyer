import { getRandomValues } from "expo-crypto";
import { provideRandomValues } from "../../random-values";
import { completeElements } from "./elements";
import { provideLocalStorage } from "./local-storage";

provideRandomValues(getRandomValues);
provideLocalStorage();
completeElements();
