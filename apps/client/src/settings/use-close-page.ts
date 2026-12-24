import { useFrame } from "../frame/frame-context";

/** Closes the page `id` once what it's for is done, back to the page it was opened from. */
export function useClosePage(id: string): () => void {
  const { places } = useFrame();
  return () => {
    const index = places.place.get().trail.findIndex((step) => step.id === id);
    if (index > 0) places.closeFrom(index);
  };
}
