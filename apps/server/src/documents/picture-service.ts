import { Code, ConnectError, createConnectRouter, type ServiceImpl } from "@connectrpc/connect";
import { createFetchHandler } from "@connectrpc/connect/protocol";
import { pictureAt } from "@foyer/shared/documents";
import { PictureService } from "@foyer/shared/gen/foyer/documents/v1/picture_pb";
import { sessionIn, signedInMember } from "../signed-in";
import { documentsOf } from "./sync";

const full =
  "Pictures already take all the room the household keeps for them. Delete some to make room.";

const pictureService: ServiceImpl<typeof PictureService> = {
  async upload({ pictureId, picture, thumbnail }, context) {
    const member = await signedInMember(context);
    const store = documentsOf({ headers: context.requestHeader, url: context.url });
    await store.join({ id: member.id, name: member.name });
    const uploaded = await store.keepPicture(member.id, { pictureId, picture, thumbnail });
    if (uploaded === "full") throw new ConnectError(full, Code.ResourceExhausted);
    if (uploaded !== "uploaded") throw new ConnectError(uploaded.refused, Code.InvalidArgument);
    return {};
  },
};

const router = createConnectRouter({ grpc: false, grpcWeb: false }).service(
  PictureService,
  pictureService,
);

const handlers = new Map(
  router.handlers.map((handler) => [handler.requestPath, createFetchHandler(handler)]),
);

/** Answers a call to the new app's services, or a request for one of its pictures' files, or gives
 *  null for any other request. A file goes only to a member who sees a line that shows it, as a JPEG
 *  they keep for good. Anyone else gets the same 404 as for one that doesn't exist. */
export async function handlePictures(request: Request): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  const call = handlers.get(pathname);
  if (call) return call(request);
  const asked = pictureAt(pathname);
  if (!asked) return null;
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const session = await sessionIn(request);
  if (!session) return notThere(401);
  const store = documentsOf(request);
  await store.join({ id: session.member.id, name: session.member.name });
  const bytes = await store.picture(session.member.id, asked.pictureId, asked.file);
  if (!bytes) return notThere(404);
  const headers = new Headers({
    "Content-Type": "image/jpeg",
    "Content-Length": String(bytes.length),
    "Cache-Control": "private, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  });
  if (session.cookie) headers.append("Set-Cookie", session.cookie);
  return new Response(request.method === "HEAD" ? null : bytes, { headers });
}

function notThere(status: number): Response {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}
