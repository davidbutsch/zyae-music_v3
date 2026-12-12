import { distinctArt, drawSquare, loadArt } from "./art";

import { Track } from "@/types";
import { createCanvas } from "canvas";

const SIZE = 600;

/**
 * A playlist's cover from four of its albums in a 2×2 grid (the first four
 * different ones). Returns null when four could not be loaded.
 */
export const renderGridCover = async (tracks: Track[]): Promise<Buffer | null> => {
  const half = SIZE / 2;
  const images = (
    await Promise.all(distinctArt(tracks, 8).map((track) => loadArt(track, half)))
  ).filter((image) => image);
  if (images.length < 4) return null;

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");
  images
    .slice(0, 4)
    .forEach((image, i) =>
      drawSquare(ctx, image!, (i % 2) * half, Math.floor(i / 2) * half, half)
    );
  return canvas.toBuffer("image/png");
};
