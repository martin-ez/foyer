import { syncPath } from "@foyer/shared/documents";
import { handleCall, isCall } from "./calls";
import { commandLinePath, serveCommandLine } from "./command-line";
import { copyPath, handleCopy } from "./copy";
import { handleDocumentsCall } from "./documents/calls";
import { handleGoogleCalendar } from "./documents/google/connecting";
import { handlePictureFiles } from "./documents/picture-service";
import { handleDocumentsSync } from "./documents/sync";
import { handleRestore, restorePath } from "./restore";
import { handleSignIn } from "./sign-in";
import { serveWebApp } from "./web-app";

export { Documents } from "./documents/documents";
export { Household } from "./household";

export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/auth/")) {
      return (await handleGoogleCalendar(request)) ?? handleSignIn(request);
    }
    if (isCall(pathname)) return handleCall(request);
    if (pathname === syncPath) return handleDocumentsSync(request);
    if (pathname === restorePath) return handleRestore(request);
    if (pathname === copyPath) return handleCopy(request);
    if (pathname === commandLinePath) return serveCommandLine(request);
    return (
      (await handleDocumentsCall(request)) ??
      (await handlePictureFiles(request)) ??
      serveWebApp(request)
    );
  },
} satisfies ExportedHandler<Env>;
