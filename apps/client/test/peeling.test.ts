import { describe, expect, it } from "vitest";
import { offThePage } from "../src/page/peeling";

const page = { width: 600, height: 800 };
const edge = 12;

describe("offThePage", () => {
  it("keeps a finger on the paper of a page the desk shows whole", () => {
    const shown = { x: -50, y: -40, width: 700, height: 880 };

    expect(offThePage({ x: 300, y: 400 }, page, shown, edge)).toBe(false);
    expect(offThePage({ x: 0, y: 0 }, page, shown, edge)).toBe(false);
    expect(offThePage({ x: 600, y: 800 }, page, shown, edge)).toBe(false);
  });

  it("takes a finger off the page on the desk around it, at each of its edges", () => {
    const shown = { x: -50, y: -40, width: 700, height: 880 };

    expect(offThePage({ x: -1, y: 400 }, page, shown, edge)).toBe(true);
    expect(offThePage({ x: 601, y: 400 }, page, shown, edge)).toBe(true);
    expect(offThePage({ x: 300, y: -1 }, page, shown, edge)).toBe(true);
    expect(offThePage({ x: 300, y: 801 }, page, shown, edge)).toBe(true);
  });

  it("takes a finger off a page larger than the desk at the edge of what the desk shows", () => {
    const shown = { x: 100, y: 200, width: 300, height: 400 };

    expect(offThePage({ x: 250, y: 400 }, page, shown, edge)).toBe(false);
    expect(offThePage({ x: 112, y: 400 }, page, shown, edge)).toBe(false);
    expect(offThePage({ x: 111, y: 400 }, page, shown, edge)).toBe(true);
    expect(offThePage({ x: 389, y: 400 }, page, shown, edge)).toBe(true);
    expect(offThePage({ x: 250, y: 205 }, page, shown, edge)).toBe(true);
    expect(offThePage({ x: 250, y: 595 }, page, shown, edge)).toBe(true);
  });

  it("goes by the paper alone before the desk is laid out", () => {
    expect(offThePage({ x: 2, y: 2 }, page, null, edge)).toBe(false);
    expect(offThePage({ x: -2, y: 2 }, page, null, edge)).toBe(true);
  });
});
