import { syncPath } from "@foyer/shared";
import { handleCall, isCall } from "./calls";
import { commandLinePath, serveCommandLine } from "./command-line";
import { handleConnector } from "./connector/connector";
import { copyPath, handleCopy } from "./copy";
import { handleDocumentsCall } from "./documents-calls";
import { handleGoogleCalendar } from "./google/connecting";
import { handlePictureFiles } from "./picture-service";
import { handleRestore, restorePath } from "./restore";
import { handleSignIn } from "./sign-in";
import { handleDocumentsSync } from "./sync";
import { serveWebApp } from "./web-app";

export { Documents } from "./documents";

export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    const toApp = await handleConnector(request);
    if (toApp) return toApp;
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
