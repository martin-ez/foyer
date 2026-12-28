export {
  type ChangeValue,
  change,
  type DocumentRow,
  documentRows,
  holdsOf,
  type ItemHolds,
  newRow,
  placeAfter,
  titleAndRest,
  turnIntoItem,
  turnsIntoText,
} from "./actions";
export {
  type Blanket,
  type BlanketTwist,
  blanketTwists,
  type Cloth,
  canBeSewn,
  cantCover,
  clothsOf,
  isBlanketFinished,
  isTied,
  type LaidCloths,
  laidAsSolved,
  laidIfItFits,
  lengthOfStrip,
  nothingLaid,
  placeOnBoard,
  readBlanket,
  type SquareOfCloth,
  sizeOfCloth,
  solvedBlanket,
  squaresOfCloth,
  squaresUnder,
  stillToCome,
  withCloth,
  withCut,
  withoutCut,
  writeBlanket,
} from "./blanket";
export { blanketKindOf, blanketOf, makeBlanketOf } from "./blanket-days";
export {
  asBudgetKind,
  type BudgetItemValue,
  budgetItemProblem,
  budgetItemValue,
  everyBudgetKind,
  isDated,
  isPayable,
  monthlyAmount,
  showsOnDays,
} from "./budget";
export {
  atStart,
  changeAmount,
  changeDue,
  changeOften,
  changeOwed,
  changePaidByHand,
  headingToItem,
  itemToHeading,
  type KindRows,
  leaveBudgetItem,
  moveBack,
  moveToKind,
  newBudgetHeading,
  newBudgetItem,
} from "./budget-actions";
export { type DueDate, dueBetween } from "./budget-due";
export {
  type BudgetPart,
  type BudgetReading,
  type BudgetSection,
  billsInOrder,
  budgetStrip,
  nextDue,
  type PlanValue,
  partsOf,
  placeInBudget,
  readBudget,
  workOutDebt,
} from "./budget-plan";
export {
  connectionCodeFrom,
  connectionCodeLetters,
  connectionNameLimit,
  connectionNameProblem,
} from "./connection";
export { addDays, addMonths, daysBetween, daysIn, isIsoDate, monthOf } from "./dates";
export {
  changeIcon,
  changeRepeat,
  changesOneDate,
  changeTick,
  changeTimes,
  changeWhen,
  skipDate,
  timesAllDates,
} from "./dating";
export {
  type Clock,
  canBeTicked,
  comingUp,
  type DatedHousehold,
  type DatedItem,
  type DayHolds,
  datesBetween,
  holdsOn,
  occurrenceNow,
  onToday,
} from "./days";
export {
  type DebtWorkedOut,
  debtBalanceProblem,
  debtRateLimit,
  debtRateProblem,
  wasPaidOffBefore,
} from "./debt";
export { hidesDone, isDoneBy, type TickedHousehold } from "./done-tasks";
export {
  changesBackTo,
  draftNameLimit,
  draftNameProblem,
  dueFrom,
  latestStatements,
  undoneDraftName,
} from "./draft";
export {
  type DraftMark,
  draftedValue,
  impliedByKind,
  inDraft,
  type LaidDraft,
  layDraft,
  openDrafts,
  undoInDraft,
} from "./drafting";
export { descriptionOver } from "./from-google";
export {
  addHabit,
  changeHabitColour,
  deleteHabit,
  isGoingOn,
  startHabitAgain,
} from "./habit-actions";
export {
  type HabitCount,
  habitCount,
  habitDepths,
  mondayOf,
  type QuiltPiece,
  quiltPieces,
  quiltPiecesLimit,
} from "./habits";
export {
  type Arrow,
  areAllNew,
  type Handed,
  type HandedDown,
  type HandMeDowns,
  handedDown,
  handedFrom,
  handOn,
  handsOnTo,
  isHanded,
  isNewWord,
  type LetterOf,
  lettersBeside,
  lettersOn,
  moveAlong,
  nothingHanded,
  type PuzzleLanguage,
  readHandMeDowns,
  readWord,
  takeHome,
  type WordBoard,
  type WordBoardName,
  wordBoard,
  writeHandMeDowns,
} from "./hand-me-downs";
export {
  handMeDownsKindOf,
  handMeDownsOf,
  makeHandMeDownsOf,
  type WordLists,
} from "./hand-me-downs-days";
export {
  defaultMemberColour,
  defaultPaint,
  type MemberColour,
  memberColours,
  mixPaint,
  type PaintValue,
  paintProblem,
  type SomePaint,
  wholePaint,
} from "./household";
export { isId, newId } from "./id";
export {
  dayOf,
  hasTime,
  iconProblem,
  isTimeZone,
  lastDayOf,
  limitTitle,
  movedTo,
  timeOf,
  titleLimit,
  titleProblem,
  type WhenValue,
  whenProblem,
} from "./item";
export { jpegSize } from "./jpeg";
export { linkAlone, linkChoices, mentionsOf } from "./links";
export { type MarkdownRow, rowsFromMarkdown, textFromMarkdown } from "./markdown";
export {
  amountDecimal,
  amountTyped,
  amountWords,
  minorDigits,
  readAmount,
  roundAmountWords,
  titleAndAmount,
} from "./money";
export { isHeading, moveRows, moveRowsToEnd, movesAlong, stepOf, stepRows } from "./moving";
export {
  type BudgetOften,
  budgetOftens,
  budgetRepeat,
  oftenOf,
  repeatOnceDue,
} from "./often";
export {
  byPosition,
  isPosition,
  orderBetween,
  positionAtEnd,
  positionsInOrder,
} from "./order";
export { type DatedEvent, otherEventsBetween } from "./other-events";
export {
  type PictureFile,
  pictureFilesProblem,
  pictureLimits,
  pictureStorageLimit,
} from "./picture";
export {
  addAt,
  addOver,
  addTaskOn,
  moveDate,
  moveToSpace,
  putOn,
  putOnPage,
} from "./planning";
export {
  type Axis,
  comesFrom,
  fewestSlides,
  heldSquare,
  isHeld,
  lineOf,
  linesWith,
  type Puzzle,
  readPuzzle,
  type Slide,
  squaresAfter,
  type Twist,
  twistNames,
  type UntangledYarn,
  withSlide,
  writePuzzle,
  type Yarn,
  type YarnOnBoard,
  yarnOn,
} from "./puzzle";
export { explainOnce, solvePuzzle } from "./puzzle-changes";
export { makePuzzleOf, puzzleKindOf, puzzleOf } from "./puzzle-days";
export {
  type ExplainedOnce,
  explainedOnce,
  type GameName,
  gamesSolved,
  isExplainedOnce,
  puzzleColour,
  puzzleName,
  type SolvedGame,
  solvedProblem,
  withSolved,
} from "./puzzle-games";
export {
  datesBefore,
  datesOf,
  firstOccurrence,
  formatRepeat,
  type MonthlyOn,
  moveDates,
  occurrenceAfter,
  parseRepeat,
  repeatCountLimit,
  repeatFromGoogle,
  repeatOn,
  type SeriesRule,
  type Weekday,
  weekdayOn,
  weekdays,
} from "./repeat";
export {
  budgetOftenWords,
  dayOfMonthWords,
  dayOfYearWords,
  everyWords,
  isEveryDay,
  isWorkdays,
  listed,
  oftenWords,
  repeatUnits,
  ruleWords,
  scheduleWords,
  weekdayNames,
} from "./repeat-words";
export {
  canRepeat,
  countedFrom,
  countedIn,
  datesPassed,
  endingBy,
  isSameRule,
  onceRepeating,
  type RepeatEnd,
  type Repeating,
  readyRules,
  repeatingOf,
  waysInMonth,
  withDayTurned,
} from "./repeating";
export {
  type Asked,
  askedIn,
  bestFirst,
  type FoundBy,
  foldWords,
  inDocument,
  onOneLine,
  placeOfWords,
  type WordsPlace,
} from "./searching";
export {
  afterTick,
  beforeTick,
  type ChangedDate,
  currentOccurrence,
  type OccurrenceValue,
  occurrenceOf,
  occurrenceStillOn,
  occurrencesAfter,
  occurrencesBetween,
  repeatProblem,
  repeatsFromTick,
  repeatsOn,
  type SeriesHistory,
  type SeriesItem,
} from "./series";
export { changeLaterOnes, makeTask, moveAll, ownItem } from "./series-actions";
export {
  budgetColour,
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
export { orderSpace, sharingParameter, sharingPath, spacesInOrder } from "./spaces";
export {
  buildsOn,
  deviceParameter,
  holdLifetime,
  idsChangedBy,
  limitsLiftAt,
  needsConnection,
  pictureAt,
  picturePath,
  syncCloseCodes,
  syncPath,
  typingsPerSecond,
} from "./sync";
export {
  itemMark,
  itemsLinkedIn,
  joinTexts,
  linkedItem,
  plainText,
  readText,
  type TextRun,
  textLimit,
  textOf,
  textProblem,
  webAddress,
  webMark,
  writeText,
} from "./text";
export { dayIn, isTimeOfDay, minutesIntoDay, minutesOf, timeOfDay } from "./time";
export { shownIn, writtenAs } from "./time-zone";
export { hasOnlyWhatTheyGave, type Things, takesBack, type Undoing } from "./undoing";
export { takesBackInDraft } from "./undoing-drafts";
export {
  endingOn,
  lasting,
  lengthOf,
  startingAt,
  startingOn,
  usualLength,
  withoutTime,
} from "./when";
export {
  addPicture,
  addPictureAfter,
  addRow,
  addRows,
  addTask,
  type DocumentRows,
  holdsWords,
  joinToAbove,
  leaveRow,
  type NewRow,
  openLine,
  type PictureValue,
  putInside,
  type RowKind,
  stopTask,
  takeOut,
  turnRow,
  typedStart,
  type Written,
} from "./writing";

/** The product name, as the backend's status gives it. */
export const appName = "Foyer";
