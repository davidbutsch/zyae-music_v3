import { CanvasRenderingContext2D, Image, loadImage } from "canvas";

import { Thumbnail, Track } from "@/types";

const SIZED = /googleusercontent\.com\/.*=w\d+-h\d+/;

/** A track's largest picture. */
const largest = (track: Track): Thumbnail | undefined =>
  [...(track.thumbnails || [])].sort(
    (a, b) => Number(b.width) - Number(a.width)
  )[0];

/** The track's art at `size` pixels, when YouTube Music can size it; else as it is. */
export const artUrl = (track: Track, size: number) => {
  const url = largest(track)?.url || "";
  return SIZED.test(url)
    ? url.replace(/=w\d+-h\d+.*$/, `=w${size}-h${size}-l90-rj`)
    : url;
};

/**
 * The tracks' art, one per album (tracks of one album share it), in their order:
 * what a playlist's cover is made of.
 */
export const distinctArt = (tracks: Track[], max: number) => {
  const seen = new Set<string>();
  const art: Track[] = [];
  for (const track of tracks) {
    if (art.length >= max) break;
    const url = largest(track)?.url;
    if (!url) continue;
    const key = track.album?.id || url.replace(/=[^=/]*$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    art.push(track);
  }
  return art;
};

export const loadArt = async (track: Track, size: number): Promise<Image | null> => {
  try {
    return await loadImage(artUrl(track, size));
  } catch {
    return null;
  }
};

/** Draws an image into a square, cropped to its middle (video stills are wide). */
export const drawSquare = (
  ctx: CanvasRenderingContext2D,
  image: Image,
  x: number,
  y: number,
  size: number
) => {
  const side = Math.min(image.width, image.height);
  ctx.drawImage(
    image,
    (image.width - side) / 2,
    (image.height - side) / 2,
    side,
    side,
    x,
    y,
    size,
    size
  );
};

/** a stable number from a string */
export const hash = (text: string) => {
  let h = 2166136261;
  for (const char of text) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  return h >>> 0;
};
