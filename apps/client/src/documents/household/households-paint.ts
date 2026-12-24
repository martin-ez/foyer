import { defaultPaint, type PaintValue, wholePaint } from "@foyer/shared/documents";
import { useMemo } from "react";
import { useView } from "./household-context";

/** The household's mix of paint, or the one a household starts with until it's known. */
export function useHouseholdsPaint(): PaintValue {
  const paint = useView(({ rows }) => rows.household?.paint);
  return useMemo(() => (paint ? wholePaint(paint) : defaultPaint), [paint]);
}
