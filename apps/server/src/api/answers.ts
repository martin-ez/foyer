import { BudgetService } from "@foyer/shared/gen/foyer/api/v1/budget_pb";
import { CalendarService } from "@foyer/shared/gen/foyer/api/v1/calendar_pb";
import { HabitService } from "@foyer/shared/gen/foyer/api/v1/habit_pb";
import { HistoryService } from "@foyer/shared/gen/foyer/api/v1/history_pb";
import { HouseholdService } from "@foyer/shared/gen/foyer/api/v1/household_pb";
import { ItemService } from "@foyer/shared/gen/foyer/api/v1/item_pb";
import { LineService } from "@foyer/shared/gen/foyer/api/v1/line_pb";
import { SpaceService } from "@foyer/shared/gen/foyer/api/v1/space_pb";
import { historyAnswers } from "./action-answers";
import { type Answered, type Answering, answerCall, callsOf } from "./answering";
import { budgetAnswers } from "./budget-answers";
import { calendarAnswers } from "./calendar-answers";
import { habitAnswers } from "./habit-answers";
import { householdAnswers } from "./household-answers";
import { itemAnswers } from "./item-answers";
import { lineAnswers } from "./line-answers";
import { spaceAnswers } from "./space-answers";

const calls = new Map([
  ...callsOf(BudgetService, budgetAnswers),
  ...callsOf(CalendarService, calendarAnswers),
  ...callsOf(HabitService, habitAnswers),
  ...callsOf(HistoryService, historyAnswers),
  ...callsOf(HouseholdService, householdAnswers),
  ...callsOf(ItemService, itemAnswers),
  ...callsOf(LineService, lineAnswers),
  ...callsOf(SpaceService, spaceAnswers),
]);

/** Answers an encoded call to one of the services that programs act through, by its path. */
export async function answer(
  path: string,
  request: Uint8Array,
  asked: Answering,
): Promise<Answered> {
  const call = calls.get(path);
  if (!call) throw new Error(`The household has no answer to ${path}.`);
  return answerCall(call, request, asked);
}
