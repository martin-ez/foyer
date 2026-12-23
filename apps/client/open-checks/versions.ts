import path from "node:path";
import { checksBackendAt } from "../web-checks/addresses";

/** A version of the web app the open checks open: its name in the report, its files, the export
 *  of its web app, and the address of its own backend, which serves that export. */
export type Version = { name: string; checkout: string; webApp: string; backend: string };

/** The versions a run opens: this checkout's and, before it, the commit's in `OPEN_AGAINST` when
 *  it's set, which `run.sh` exports and whose backend takes the next port. */
export function versionsToOpen(): Version[] {
  const thisVersion = {
    name: "this checkout",
    checkout: path.join(__dirname, "../../.."),
    webApp: path.join(__dirname, "export"),
    backend: checksBackendAt(8791),
  };
  const { OPEN_AGAINST: name, OPEN_AGAINST_CHECKOUT: checkout } = process.env;
  if (!name || !checkout) return [thisVersion];
  const webApp = path.join(checkout, "apps/client/dist");
  return [{ name, checkout, webApp, backend: nextPort(thisVersion.backend) }, thisVersion];
}

function nextPort(address: string): string {
  const next = new URL(address);
  next.port = String(Number(next.port) + 1);
  return next.origin;
}
