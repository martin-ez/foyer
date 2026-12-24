import { env } from "cloudflare:workers";
import { tarEnd, tarEntry } from "@foyer/cli/tar";

/** Where the household serves its command line, as a package that npm installs. */
export const commandLinePath = "/cli.tgz";

const packed = "/cli/package.tar";

/** Answers with the command line as a package that knows the address it was installed from. */
export async function serveCommandLine(request: Request): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const { origin } = new URL(request.url);
  const files = await env.WEB_APP.fetch(new URL(packed, origin));
  if (!files.ok) return new Response("This Foyer has no command line.", { status: 404 });
  const household = new TextEncoder().encode(`${JSON.stringify({ address: origin })}\n`);
  const whole = new Blob([
    await files.arrayBuffer(),
    tarEntry("package/household.json", household),
    tarEnd,
  ]);
  return new Response(whole.stream().pipeThrough(new CompressionStream("gzip")), {
    headers: { "Content-Type": "application/gzip", "Cache-Control": "no-cache" },
  });
}
