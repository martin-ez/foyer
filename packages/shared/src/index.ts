export { addDays, addMonths, daysBetween, daysIn, isIsoDate, monthOf } from "./dates";
export { isId, newId } from "./id";
export {
  firstOccurrence,
  formatRepeat,
  type MonthlyOn,
  nextDate,
  occurrenceAfter,
  parseRepeat,
  type RepeatFrom,
  type RepeatRule,
  type SeriesRule,
  type Weekday,
  weekdayOn,
  weekdays,
} from "./repeat";
export {
  defaultSpaceColour,
  isSpaceColour,
  type SpaceColour,
  spaceColours,
} from "./space-colour";
export {
  clashingName,
  freeSpaceName,
  nameClashProblem,
  spaceNameLimit,
  spaceNameProblem,
} from "./space-name";
export { dayIn, isTimeOfDay, minutesIntoDay, minutesOf, timeOfDay } from "./time";

/** The product name, as the backend's status gives it. */
export const appName = "Foyer";
