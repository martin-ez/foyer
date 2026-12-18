/** The browser's own fetch, for pictures' files. */
export const pictureFetch: typeof globalThis.fetch = (input, init) => globalThis.fetch(input, init);
