import { imageFileAt, syncPath } from "@foyer/shared";
import { handleCall, isCall } from "./calls";
import { serveImageFile } from "./image-service";
import { handleRestore, restorePath } from "./restore";
import { handleSignIn } from "./sign-in";
import { handleSyncConnection } from "./sync";
import { serveWebApp } from "./web-app";

export { Documents } from "./documents/documents";
export { Household } from "./household";

export default {
  fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/auth/")) return handleSignIn(request);
    if (isCall(pathname)) return handleCall(request);
    if (pathname === syncPath) return handleSyncConnection(request);
    if (pathname === restorePath) return handleRestore(request);
    const imageFile = imageFileAt(pathname);
    if (imageFile) return serveImageFile(request, imageFile);
    return serveWebApp(request);
  },
} satisfies ExportedHandler<Env>;
