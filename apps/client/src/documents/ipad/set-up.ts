import "expo-sqlite/localStorage/install";
import { getRandomValues } from "expo-crypto";
import { provideRandomValues } from "../../random-values";
import { completeElements } from "./elements";

provideRandomValues(getRandomValues);
completeElements();
