declare module "*?raw" {
  const text: string;
  export default text;
}

interface ImportMeta {
  /** The modules whose path matches a pattern, by path. Vite fills it in when the tests are built. */
  glob<Module>(
    pattern: string,
    options: { query: string; import: "default"; eager: true },
  ): Record<string, Module>;
}
