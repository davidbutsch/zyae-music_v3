import "./renderMixCover";
import { createCanvas } from "canvas";

import { Logger } from "@/loaders";
import { PlaylistModel } from "@/models";
import { getColors } from "../getColors";
import { bannerVersion, saveBanner, saveCover } from "./saveCover";
import { BANNER_SIZE } from "./renderMixBanner";

// A stand-in cover for Discover playlists and mood mixes, until they get their own: a
// diagonal gradient in two colours picked from the playlist's id, with a small label
// ("Discover Hip-Hop", "Sad") and the name at the bottom.

const SIZE = 600;
const PADDING = 44;

// the mix covers' font (Roboto 500), registered there: registering its file again under
// another name takes it from them, and their names fall back to a default font
const FONT = "ZyaeCover";

const hash = (text: string) => {
  let h = 2166136261;
  for (const char of text) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  return h >>> 0;
};

/** Breaks the name into lines that fit, at most three (the last one cut short). */
const lines = (
  ctx: { measureText: (text: string) => { width: number } },
  text: string,
  width: number
): string[] => {
  const result: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= width || !line) line = next;
    else {
      result.push(line);
      line = word;
    }
  }
  if (line) result.push(line);
  if (result.length > 3) {
    result.length = 3;
    result[2] = `${result[2].replace(/\s+\S*$/, "")}…`;
  }
  return result;
};

/** The gradient, in two colours picked from `seed`, on a canvas `size` square. */
const paintGradient = (seed: string, size: number) => {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext("2d");

  const h = hash(seed);
  const hue = h % 360;
  // a neighbouring hue, a little apart, so the two always go together
  const hue2 = (hue + 40 + ((h >> 9) % 60)) % 360;

  const gradient = ctx.createLinearGradient(0, 0, size, size);
  gradient.addColorStop(0, `hsl(${hue}, 70%, 58%)`);
  gradient.addColorStop(1, `hsl(${hue2}, 65%, 30%)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return canvas;
};

/** in the banners' file names: changed when they are drawn differently */
export const GRADIENT_BANNER_VERSION = "grad1";

/**
 * The page's banner: the gradient alone, a little darker under the header's buttons
 * (the page writes the name under it).
 */
export const renderGradientBanner = (seed: string) => {
  const canvas = paintGradient(seed, BANNER_SIZE);
  const ctx = canvas.getContext("2d");
  const shade = ctx.createLinearGradient(0, 0, 0, BANNER_SIZE * 0.3);
  shade.addColorStop(0, "rgba(0,0,0,.3)");
  shade.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, BANNER_SIZE, BANNER_SIZE * 0.3);
  return canvas.toBuffer("image/jpeg", { quality: 0.9 });
};

export const renderGradientCover = (title: string, label: string, seed: string) => {
  const canvas = paintGradient(seed, SIZE);
  const ctx = canvas.getContext("2d");

  // darker at the bottom, under the text
  const shade = ctx.createLinearGradient(0, SIZE * 0.45, 0, SIZE);
  shade.addColorStop(0, "rgba(0, 0, 0, 0)");
  shade.addColorStop(1, "rgba(0, 0, 0, 0.45)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, SIZE, SIZE);

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#fff";

  ctx.font = `500 64px ${FONT}`;
  const titleLines = lines(ctx, title, SIZE - 2 * PADDING);
  let y = SIZE - PADDING;
  for (const line of [...titleLines].reverse()) {
    ctx.fillText(line, PADDING, y);
    y -= 72;
  }

  ctx.font = `500 26px ${FONT}`;
  ctx.globalAlpha = 0.8;
  ctx.fillText(label.toUpperCase(), PADDING, y + 18);
  ctx.globalAlpha = 1;

  return canvas.toBuffer("image/png");
};

/**
 * Draws the playlist's stand-in cover, unless it has one for this name and label
 * already, and puts it on the playlist (with its colours). The playlist is not saved.
 */
export const updateGradientCover = async (
  playlist: InstanceType<typeof PlaylistModel>,
  label: string
) => {
  const key = `${label}|${playlist.title}`;
  if (bannerVersion(playlist.banner) != GRADIENT_BANNER_VERSION)
    try {
      playlist.banner = await saveBanner(
        playlist.id,
        renderGradientBanner(playlist.id),
        GRADIENT_BANNER_VERSION
      );
    } catch (err) {
      Logger.error(`Banner for ${playlist.id} failed: ${err}`);
    }
  if (playlist.cover?.kind == "gradient" && playlist.cover.key == key) return;
  try {
    const png = renderGradientCover(playlist.title, label, playlist.id);
    const url = await saveCover(playlist.id, png);
    playlist.thumbnails = [{ url, width: 600, height: 600 }];
    playlist.palette = await getColors(`data:image/png;base64,${png.toString("base64")}`);
    playlist.cover = { kind: "gradient", key };
  } catch (err) {
    Logger.error(`Cover for ${playlist.id} failed: ${err}`);
  }
};
