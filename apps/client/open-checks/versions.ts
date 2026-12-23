import path from "node:path";
import { checksBackendAt } from "../web-checks/addresses";

/** A version of the web app the open checks open: its name in the report, its files, the export
 *  of its web app, and the address of its own backend, which serves that export. */
export type Version = { name: string; checkout: string; webApp: string; backend: string };

/** The version in this checkout. */
export const thisVersion: Version = {
  name: "this checkout",
  checkout: path.join(__dirname, "../../.."),
  webApp: path.join(__dirname, "export"),
  backend: checksBackendAt(8791),
};

/** The versions a run opens: this checkout's and, before it, the commit's in `OPEN_AGAINST` when
 *  it's set, which `run.sh` exports and whose backend takes the next port. */
export const versions: Version[] = [...versionToCompare(), thisVersion];

function versionToCompare(): Version[] {
  const { OPEN_AGAINST: name, OPEN_AGAINST_CHECKOUT: checkout } = process.env;
  if (!name || !checkout) return [];
  const backend = new URL(thisVersion.backend);
  backend.port = String(Number(backend.port) + 1);
  return [
    { name, checkout, webApp: path.join(checkout, "apps/client/dist"), backend: backend.origin },
  ];
}
