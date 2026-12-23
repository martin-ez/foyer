import { imageFileAt, syncPath } from "@foyer/shared";
import { syncPath as documentsSyncPath } from "@foyer/shared/documents";
import { SessionService } from "@foyer/shared/gen/foyer/session/v1/session_pb";
import { handleCall, isCall } from "./calls";
import { handleConversion } from "./conversion/service";
import { handleDocumentsCall } from "./documents/calls";
import { handleGoogleCalendar } from "./documents/google/connecting";
import { handlePictureFiles } from "./documents/picture-service";
import { documentsOf, handleDocumentsSync } from "./documents/sync";
import { handleTrial } from "./documents/trial/service";
import { serveImageFile } from "./image-service";
import { handleRestore, restorePath } from "./restore";
import { handleSignIn } from "./sign-in";
import { sessionIn } from "./signed-in";
import { handleSwitch } from "./switch/service";
import { handleSyncConnection } from "./sync";
import { serveWebApp } from "./web-app";

export { Documents } from "./documents/documents";
export { Household } from "./household";

const signOutPath = `/${SessionService.typeName}/${SessionService.method.signOut.name}`;

export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/auth/")) {
      return (await handleGoogleCalendar(request)) ?? handleSignIn(request);
    }
    if (pathname === signOutPath) return signOut(request);
    if (isCall(pathname)) return handleCall(request);
    if (pathname === syncPath) return handleSyncConnection(request);
    if (pathname === documentsSyncPath) return handleDocumentsSync(request);
    if (pathname === restorePath) return handleRestore(request);
    const imageFile = imageFileAt(pathname);
    if (imageFile) return serveImageFile(request, imageFile);
    return (
      (await handleConversion(request)) ??
      (await handleSwitch(request)) ??
      (await handleTrial(request)) ??
      (await handleDocumentsCall(request)) ??
      (await handlePictureFiles(request)) ??
      serveWebApp(request)
    );
  },
} satisfies ExportedHandler<Env>;

async function signOut(request: Request): Promise<Response> {
  const session = await sessionIn(request).catch(() => null);
  const answer = await handleCall(request);
  if (session && answer.ok) {
    await documentsOf(request)
      .endSession(session.sessionId)
      .catch((error) =>
        console.error(`Closing a signed-out session's connections failed: ${error}`),
      );
  }
  return answer;
}
