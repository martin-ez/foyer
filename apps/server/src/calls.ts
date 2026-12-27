import { createConnectRouter } from "@connectrpc/connect";
import { createFetchHandler } from "@connectrpc/connect/protocol";
import { AuthService } from "@foyer/shared/gen/foyer/api/v1/auth_pb";
import { BudgetService } from "@foyer/shared/gen/foyer/api/v1/budget_pb";
import { CalendarService } from "@foyer/shared/gen/foyer/api/v1/calendar_pb";
import { HabitService } from "@foyer/shared/gen/foyer/api/v1/habit_pb";
import { HistoryService } from "@foyer/shared/gen/foyer/api/v1/history_pb";
import { HouseholdService } from "@foyer/shared/gen/foyer/api/v1/household_pb";
import { ItemService } from "@foyer/shared/gen/foyer/api/v1/item_pb";
import { LineService } from "@foyer/shared/gen/foyer/api/v1/line_pb";
import { SpaceService } from "@foyer/shared/gen/foyer/api/v1/space_pb";
import { CaptureService } from "@foyer/shared/gen/foyer/capture/v1/capture_pb";
import { ConnectionService } from "@foyer/shared/gen/foyer/documents/v1/connection_pb";
import { GoogleCalendarService } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { PictureService } from "@foyer/shared/gen/foyer/documents/v1/picture_pb";
import { UsageService } from "@foyer/shared/gen/foyer/documents/v1/usage_pb";
import { SearchService } from "@foyer/shared/gen/foyer/search/v1/search_pb";
import { SessionService } from "@foyer/shared/gen/foyer/session/v1/session_pb";
import { StatusService } from "@foyer/shared/gen/foyer/status/v1/status_pb";
import { answeredByHousehold } from "./api/answering";
import { authService } from "./api/auth-service";
import { householdService } from "./api/household-service";
import { captureService } from "./capture-service";
import { connectionService } from "./connection-service";
import { googleCalendarService } from "./google/service";
import { pictureService } from "./picture-service";
import { searchService } from "./search/service";
import { sessionService } from "./session-service";
import { statusService } from "./status-service";
import { usageService } from "./usage-service";

const router = createConnectRouter({ grpc: false, grpcWeb: false })
  .service(AuthService, authService)
  .service(BudgetService, answeredByHousehold(BudgetService))
  .service(CalendarService, answeredByHousehold(CalendarService))
  .service(CaptureService, captureService)
  .service(ConnectionService, connectionService)
  .service(GoogleCalendarService, googleCalendarService)
  .service(HabitService, answeredByHousehold(HabitService))
  .service(HistoryService, answeredByHousehold(HistoryService))
  .service(HouseholdService, householdService)
  .service(ItemService, answeredByHousehold(ItemService))
  .service(LineService, answeredByHousehold(LineService))
  .service(PictureService, pictureService)
  .service(SearchService, searchService)
  .service(SessionService, sessionService)
  .service(SpaceService, answeredByHousehold(SpaceService))
  .service(StatusService, statusService)
  .service(UsageService, usageService);

const handlers = new Map(
  router.handlers.map((handler) => [handler.requestPath, createFetchHandler(handler)]),
);

/** Answers a call to one of the services in the contracts, made with Connect by the apps or by a
 *  program, or gives null for any other request. Only the backend's own site can make them from a
 *  web page. */
export async function handleCall(request: Request): Promise<Response | null> {
  const handler = handlers.get(new URL(request.url).pathname);
  return handler ? handler(request) : null;
}
