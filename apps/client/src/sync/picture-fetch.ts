import { fetch } from "expo/fetch";

/** The iPad's fetch for pictures' files, which sends and reads them as bytes. */
export const pictureFetch = fetch as unknown as typeof globalThis.fetch;
