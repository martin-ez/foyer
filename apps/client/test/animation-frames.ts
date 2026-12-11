import { type Mock, vi } from "vitest";

/** Runs React Native's animations frame by frame on a fake clock, which `vi.advanceTimersByTime`
 *  moves on, and gives the mock of a phone's vibration. Needs `react-native` mocked by
 *  `react-native-web`, imported with `NODE_ENV` other than `test`, or animations end at once. */
export function animateFrameByFrame(): Mock<(pattern: number | number[]) => void> {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date", "performance"] });
  const vibrate = vi.fn<(pattern: number | number[]) => void>();
  vi.stubGlobal("window", { navigator: { vibrate } });
  vi.stubGlobal("requestAnimationFrame", (frame: (time: number) => void) =>
    setTimeout(() => frame(Date.now()), 16),
  );
  vi.stubGlobal("cancelAnimationFrame", (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
  return vibrate;
}

/** Puts the clock and the globals `animateFrameByFrame` changed back. */
export function stopAnimatingFrameByFrame(): void {
  vi.useRealTimers();
  vi.unstubAllGlobals();
}

/** Where an animated value that lay at `at` lies now, as the last frame left it. */
export function lyingOf(
  value: { addListener: (listener: (state: { value: number }) => void) => string },
  at: number,
): () => number {
  let now = at;
  value.addListener(({ value }) => {
    now = value;
  });
  return () => now;
}
