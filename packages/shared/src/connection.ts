/** The most characters a connection's name can have, counted as Unicode code points. */
export const connectionNameLimit = 60;

const unseen = /[\p{Cc}\p{Zl}\p{Zp}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;

/** Why a program that connects can't be called this, as a sentence, or null if it can. Expects the
 *  name trimmed. Characters that would change how the words around the name read can't be in it. */
export function connectionNameProblem(name: string): string | null {
  if (name === "") return "A connection's name can't be blank.";
  if (Array.from(name).length > connectionNameLimit) {
    return `A connection's name can't be longer than ${connectionNameLimit} characters.`;
  }
  return unseen.test(name) ? "A connection's name can't have control characters." : null;
}

/** The letters of the codes that connect a program. Without vowels, they never spell a word. */
export const connectionCodeLetters = "BCDFGHJKLMNPQRSTVWXZ";

const codeLength = 8;

/** The code someone typed as Foyer writes it, such as "KTRW-PLXN" for "ktrw plxn", or null when it
 *  can't be one. */
export function connectionCodeFrom(typed: string): string | null {
  const letters = typed.toUpperCase().replace(/[\s\p{Pd}]/gu, "");
  const isCode =
    letters.length === codeLength &&
    Array.from(letters).every((letter) => connectionCodeLetters.includes(letter));
  return isCode ? `${letters.slice(0, codeLength / 2)}-${letters.slice(codeLength / 2)}` : null;
}
