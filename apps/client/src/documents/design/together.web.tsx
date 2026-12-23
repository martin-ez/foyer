import type { ReactNode } from "react";

/** Keeps a few words of a sentence, and what's between them, on one line. */
export function Together({ children }: { children: ReactNode }) {
  return <span style={{ whiteSpace: "nowrap" }}>{children}</span>;
}

/** Something small drawn before a word of a sentence, `room` points from it. */
export function BeforeWord({ room, children }: { room: number; children: ReactNode }) {
  return (
    <span style={{ display: "inline-flex", verticalAlign: -1, marginRight: room }}>{children}</span>
  );
}

/** Words that `Together` keeps on one line. */
export function unbroken(words: string): string {
  return words;
}
