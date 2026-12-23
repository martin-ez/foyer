import { theHouseholdName } from "../households";
import type { TodaysStore } from "./run";

/** Today's store of the household a new store is for, both of which have the household's name. */
export function todaysStore(bindings: Env, name = theHouseholdName): TodaysStore {
  const household = bindings.HOUSEHOLD.getByName(name);
  return {
    readToday: () => household.readToday(),
    readSeries: (series) => household.readSeries(series),
    readStrokes: (pageId) => household.readStrokes(pageId),
    readPicture: (imageId) => household.readPicture(imageId),
  };
}
