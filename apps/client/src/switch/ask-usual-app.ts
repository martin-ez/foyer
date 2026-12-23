import { UsualApp } from "@foyer/shared/gen/foyer/status/v1/status_pb";
import { statusClient } from "../backend/backend";
import type { App } from "./kept-usual-app";

const longestWait = 10_000;

const apps: { [each in UsualApp]?: App } = {
  [UsualApp.TODAYS]: "todays",
  [UsualApp.NEW]: "new",
};

/** Which app opens at Foyer's usual address now, or null when the backend can't say. */
export async function askUsualApp(): Promise<App | null> {
  try {
    const { usualApp } = await statusClient.getStatus({}, { timeoutMs: longestWait });
    return apps[usualApp] ?? null;
  } catch {
    return null;
  }
}
