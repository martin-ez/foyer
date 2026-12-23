import { orderBetween } from "@foyer/shared";

const digits = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** Positions for things in a new order, as short as they can be, all after `last` if it's given. */
export function positionsAfter(last: string | null, count: number): string[] {
  const start = last === null ? "" : orderBetween(last, null);
  const width = Math.max(1, Math.ceil(Math.log(count + 1) / Math.log(digits.length)));
  return Array.from({ length: count }, (_, index) => {
    let place = "";
    for (let left = index; place.length < width; left = Math.floor(left / digits.length)) {
      place = digits.charAt(left % digits.length) + place;
    }
    return `${start}${place}V`;
  });
}
