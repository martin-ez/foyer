import { createConnectRouter } from "@connectrpc/connect";
import { createFetchHandler } from "@connectrpc/connect/protocol";
import { GoogleCalendarService } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { PictureService } from "@foyer/shared/gen/foyer/documents/v1/picture_pb";
import { UsageService } from "@foyer/shared/gen/foyer/documents/v1/usage_pb";
import { SearchService } from "@foyer/shared/gen/foyer/search/v1/search_pb";
import { googleCalendarService } from "./google/service";
import { pictureService } from "./picture-service";
import { searchService } from "./search/service";
import { usageService } from "./usage-service";

const router = createConnectRouter({ grpc: false, grpcWeb: false })
  .service(GoogleCalendarService, googleCalendarService)
  .service(PictureService, pictureService)
  .service(SearchService, searchService)
  .service(UsageService, usageService);

const handlers = new Map(
  router.handlers.map((handler) => [handler.requestPath, createFetchHandler(handler)]),
);

/** Answers a call to one of the new app's services, or gives null for any other request. */
export async function handleDocumentsCall(request: Request): Promise<Response | null> {
  const handler = handlers.get(new URL(request.url).pathname);
  return handler ? handler(request) : null;
}
