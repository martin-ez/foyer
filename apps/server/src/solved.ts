import { fromJsonString, toJsonString } from "@bufbuild/protobuf";
import {
  type PuzzleSolved,
  PuzzleSolvedSchema,
} from "@foyer/shared/gen/foyer/documents/v1/item_pb";

/** The games solved in a day of the daily puzzle, as their tick keeps them. */
export function solvedKept(solved: PuzzleSolved): string {
  return toJsonString(PuzzleSolvedSchema, solved);
}

/** The games that a tick keeps. One that only newer code knows is left out. */
export function solvedFrom(kept: string): PuzzleSolved {
  return fromJsonString(PuzzleSolvedSchema, kept, { ignoreUnknownFields: true });
}
