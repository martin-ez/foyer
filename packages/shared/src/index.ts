export {
  type BudgetKindName,
  type BudgetSums,
  budgetAmountLimit,
  budgetAmountProblem,
  budgetKindName,
  budgetKindNamed,
  budgetKinds,
  budgetRepeatProblem,
  budgetRule,
  budgetSums,
  type CountedBudgetItem,
  canBePaidByHand,
  hasDueDate,
  monthlyAmount,
} from "./budget";
export {
  budgetDraftNameLimit,
  budgetDraftNameProblem,
  changesBackTo,
  dueDateFrom,
  latestStatements,
} from "./budget-draft";
export { calendarName } from "./calendar";
export {
  type Box,
  type CalendarLayout,
  calendarLayout,
  calendarPageOf,
  calendarStickerSize,
  type DayHead,
  type DayOnPage,
  dayColumn,
  dayLayout,
  dayTimeline,
  heightOfTime,
  inHead,
  monthLayout,
  monthSquare,
  type RuledLine,
  type Ruling,
  type Sheet,
  type Timeline,
  timeAtHeight,
  timelineStep,
  weekLayout,
} from "./calendar-layout";
export {
  afterPlan,
  type CalendarPageKind,
  type CalendarStickerPlan,
  calendarPageId,
  type DayClock,
  type DayShowing,
  type DaySpot,
  type DaysOf,
  dayAt,
  daysShowing,
  dropOnCalendar,
  dropOnDayPage,
  layOutDay,
  layOutDayPage,
  longestShown,
  type OnCalendar,
  type OnDayPage,
  onDayPageFrom,
  onDayPageOf,
  type PlacedSticker,
  planCalendarStickers,
  showsDay,
  sitsAt,
  stickerSizeOn,
  takesCalendarStickers,
  tapOnCalendar,
  zoneClock,
} from "./calendar-stickers";
export { addDays, addMonths, daysBetween, daysIn, isIsoDate, monthOf } from "./dates";
export {
  type DebtPayoff,
  type DebtStatementOn,
  type DebtWorkedOut,
  debtBalanceProblem,
  debtHorizonYears,
  debtRateLimit,
  debtRateProblem,
  paidOffBefore,
  workOutDebt,
} from "./debt";
export {
  dayIn,
  type EventTime,
  type EventTimeFields,
  eventDate,
  eventTimeFields,
  readEventTime,
  sameEventTime,
} from "./event";
export { isId, newId } from "./id";
export {
  fittedImageSize,
  type ImageFileKind,
  imageCaptionLimit,
  imageCaptionProblem,
  imageFileAt,
  imageFileLimits,
  imageFilePath,
  imageOnSticker,
  imageShapes,
  imageSticker,
  imageStickerSize,
  imagesStorageLimit,
  limitImageCaption,
} from "./image";
export {
  decodeSamples,
  encodeSamples,
  type StrokeSamples,
  samplesProblem,
  strokeBounds,
  strokeProblem,
  strokeSampleLimit,
  strokeSizeLimit,
} from "./ink";
export {
  itemDescriptionLimit,
  itemDescriptionProblem,
  itemPositionProblem,
  itemTitleLimit,
  itemTitleProblem,
  limitItemDescription,
  limitItemTitle,
  noteTitleProblem,
} from "./item";
export { isSameShape, jpegSize } from "./jpeg";
export { listLinePositionProblem, listLineProblem } from "./list";
export { liveLimitLiftsAt, lockRenewal, lockSilence, pointsPerSecond } from "./live";
export { byPosition, orderBetween, positionAtEnd, positionsInOrder } from "./order";
export {
  a4Portrait,
  dayPageId,
  firstDayOfWeek,
  isIsoMonth,
  isWeekStart,
  itemPageId,
  monthPageId,
  monthPageSize,
  monthSquares,
  type PageKindName,
  type PageSize,
  pageSizeFor,
  weekColumns,
  weekPageId,
  weekPageSize,
  weeksIn,
} from "./page";
export { guidesNamed, isPageGuides, type PageGuides, pageGuides } from "./page-guides";
export {
  firstOccurrence,
  formatRepeat,
  type MonthlyOn,
  nextDate,
  occurrenceAfter,
  parseRepeat,
  type RepeatFrom,
  type RepeatRule,
  repeatIntervalLimit,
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
  limitSpaceName,
  nameClashProblem,
  spaceNameLimit,
  spaceNameProblem,
} from "./space-name";
export {
  fullPageStep,
  itemStickerSize,
  nextStickerSpot,
  noteHeadRoom,
  noteStickerSize,
  type PagePoint,
  pageMargin,
  type SpotLimits,
  type StickerKindName,
  type StickerOnPage,
  stickerGap,
  stickerSizeOf,
  stickerSpotOnPage,
  unknownStickerSize,
} from "./sticker-spot";
export {
  type FixtureStroke,
  fixtureStrokeAsStroke,
  readStrokeFixture,
  redrawnAt,
  strokeFixtureOf,
} from "./stroke-fixture";
export { signedOutCloseCode, syncPath } from "./sync";
export {
  mergeRuns,
  plainTextOf,
  readBlockMarkdown,
  type TextBlockContent,
  type TextBlockKind,
  type TextRun,
  textBlockLimit,
  textBlockProblem,
  textOrderLimit,
  textOrderProblem,
  writeBlockMarkdown,
} from "./text";
export { isTimeOfDay, minutesIntoDay, minutesOf, timeOfDay } from "./time";

/** The product name, shown by the app and reported by the backend. */
export const appName = "Foyer";
