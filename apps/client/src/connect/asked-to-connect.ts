import type { AskedToConnect } from "./connecting";

/** Null: apps connect at an address of the web app, which the iPad's app never opens. */
export function askedToConnect(): AskedToConnect | null {
  return null;
}

/** The address where an app asks to connect, only ever used in the web app. */
export function connectAddress(_asked: AskedToConnect): string {
  return "/";
}

/** Leaves the address that connects an app, which the iPad's app is never at. */
export function leaveConnecting(_address: string): void {}

/** Gives an app its answer, which the iPad's app never has. */
export function answerApp(_address: string): void {}
