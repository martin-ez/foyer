import { expect } from "vitest";
import { backendUrl, requestBackendWith } from "../backend";
import { convert } from "../conversion/home";

const ownersSecret = "restore-token";

/** How the household stands, as the owner's script reads it. */
export type Standing = {
  frozenAt: number | null;
  switchedAt: number | null;
  wentBackAt: number | null;
  devices: number;
  owesGoogle: boolean;
  google: {
    on: boolean;
    people: number;
    toConnectAgain: number;
    calendarsToMake: number;
    toWrite: number;
    calendarsToDelete: number;
  };
  notReady: string | null;
};

/** Asks for a step of the switch, as the owner's script does. */
export function askFor(
  body: { step: string; start?: boolean; anyway?: boolean } | string,
  token = ownersSecret,
): Promise<Response> {
  const settings: Partial<Cloudflare.Env> & { RESTORE_TOKEN: string } = {
    RESTORE_TOKEN: ownersSecret,
  };
  return requestBackendWith(settings, `${backendUrl}/switch`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** Takes a step of the switch, which can't be refused, and gives how the household then stands. */
export async function take(
  step: "status" | "freeze" | "unfreeze" | "switch" | "google" | "go-back",
): Promise<Standing> {
  const response = await askFor({ step });
  if (!response.ok) throw new Error(`${response.status}: ${await response.text()}`);
  return response.json();
}

/** Asks for a step that has to be refused, and gives why it was. */
export async function refusalOf(step: string): Promise<string> {
  const response = await askFor({ step });
  expect(response.status).toBe(409);
  return response.text();
}

/** Moves the household to the new app, from the freeze to the switch. */
export async function moveToTheNewApp(): Promise<void> {
  await take("freeze");
  expect(await convert()).toEqual([]);
  await take("switch");
}
