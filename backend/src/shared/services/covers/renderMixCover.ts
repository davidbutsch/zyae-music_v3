import { Image, ImageData, createCanvas, loadImage, registerFont } from "canvas";
import { RGB, renderMeshFrame } from "./meshFrame";

import { Track } from "@/types";
import { extractColors } from "extract-colors";
import fs from "fs";
import path from "path";

// A mix's cover: a still of the player's gradient in the colours of the mix's albums,
// with film grain, the mix's name in heavy capitals, and five of its albums stacked
// in the corner.

const SIZE = 600;
/** the app's background (#111414): the gradient is pulled towards it */
const BACKGROUND: RGB = [17, 20, 20];
/** film grain: standard deviation in 0-255 levels ("medium") */
const GRAIN = 7;
/** frames tried; the one with the clearest fold is kept (some frames have none) */
const FRAMES_TRIED = 4;
const ALBUMS = 5;

// the app's own font, Roboto, at the weight of its headings (500); bundled, as the
// server has no Roboto; read relative to the working directory,
// like the ytmusicapi script
const FONT = "ZyaeCover";
const WEIGHT = "500";
const fontFile = path.join(process.cwd(), "assets/fonts/Roboto-Medium.ttf");
if (fs.existsSync(fontFile))
  registerFont(fontFile, { family: FONT, weight: WEIGHT });

// the see-through logo in the corner, made by assets/logo/make-cover-logo.py (node-canvas
// cannot load the SVG itself)
const logoFile = path.join(process.cwd(), "assets/logo/cover-logo.png");

export const mixRgb = (a: RGB, b: RGB, t: number) =>
  a.map((v, i) => v + (b[i] - v) * t) as RGB;
const hexToRgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;

/** a stable number from a string, so a mix keeps its gradient's shape and grain */
const hash = (text: string) => {
  let h = 2166136261;
  for (const char of text) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  return h >>> 0;
};

/**
 * Album art of different artists, as large square images (video stills are not
 * square). The lead artist's comes first (in front of the stack): the mix is named
 * after them.
 */
const loadAlbums = async (tracks: Track[], leadArtist?: string) => {
  const albums: Image[] = [];
  const artists = new Set<string>();
  const byLead = (track: Track) =>
    track.artists.some((artist) => artist.id && artist.id == leadArtist) ? 0 : 1;
  for (const track of [...tracks].sort((a, b) => byLead(a) - byLead(b))) {
    if (albums.length >= ALBUMS) break;
    const artist = track.artists[0]?.id || track.artists[0]?.name;
    const url = track.thumbnails[0]?.url || "";
    if (artists.has(artist) || !/googleusercontent\.com\/.*=w\d+-h\d+/.test(url))
      continue;
    try {
      albums.push(await loadImage(url.replace(/=w\d+-h\d+.*$/, "=w544-h544-l90-rj")));
      artists.add(artist);
    } catch {
      // unavailable: the next one
    }
  }
  return albums;
};

/**
 * The player's colour recipe, from the albums: the base is the most common colour
 * pulled towards the app background, the waves the most striking colours, kept
 * apart from each other.
 */
export const gradientColors = async (albums: Image[]): Promise<RGB[]> => {
  const colors: Awaited<ReturnType<typeof extractColors>> = [];
  for (const album of albums.slice(0, 4)) {
    const canvas = createCanvas(64, 64);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(album, 0, 0, 64, 64);
    const { data } = ctx.getImageData(0, 0, 64, 64);
    colors.push(
      ...(await extractColors(
        { data: [...data], width: 64, height: 64 },
        { distance: 0.12 }
      ))
    );
  }
  if (!colors.length) return [BACKGROUND, [90, 90, 90], [60, 60, 60], [120, 120, 120]];

  const common = [...colors].sort((a, b) => b.area - a.area)[0];
  const striking = colors
    .filter((color) => color.lightness > 0.2)
    .sort(
      (a, b) => b.intensity * b.area ** 0.3 - a.intensity * a.area ** 0.3
    );
  const waves: typeof colors = [];
  for (const color of striking) {
    if (waves.length >= 3) break;
    if (
      waves.every(
        (wave) =>
          Math.abs(wave.hue - color.hue) > 0.06 ||
          Math.abs(wave.lightness - color.lightness) > 0.25
      )
    )
      waves.push(color);
  }
  while (waves.length < 3) waves.push(striking[waves.length] || common);

  return [
    mixRgb(hexToRgb(common.hex), BACKGROUND, 0.55),
    ...waves.map((wave) => hexToRgb(wave.hex)),
  ];
};

/** How much of a frame sits on a sharp edge (the fold); only where `within` (an
 * image's alpha) is solid, when given. */
const foldScore = (pixels: Uint8ClampedArray, within?: Uint8ClampedArray) => {
  const lum = (i: number) =>
    pixels[i] * 0.3 + pixels[i + 1] * 0.59 + pixels[i + 2] * 0.11;
  let edges = 0;
  for (let y = 0; y < SIZE - 1; y += 2)
    for (let x = 0; x < SIZE - 1; x += 2) {
      const o = (y * SIZE + x) * 4;
      if (within && within[o + 3] < 128) continue;
      if (Math.abs(lum(o) - lum(o + SIZE * 4)) > 9) edges++;
    }
  return edges;
};

/**
 * Tones the gradient down so the albums on it stand out (less saturated, pulled
 * towards the app background), then adds grain: grey noise, a little stronger in
 * the mid-tones, from a seeded generator.
 */
const finish = (pixels: Uint8ClampedArray, seed: number) => {
  let state = seed || 1;
  const random = () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };

  for (let i = 0; i < pixels.length; i += 4) {
    const grey = pixels[i] * 0.3 + pixels[i + 1] * 0.59 + pixels[i + 2] * 0.11;
    for (let j = 0; j < 3; j++) {
      const desaturated = pixels[i + j] + (grey - pixels[i + j]) * 0.3;
      pixels[i + j] = desaturated + (BACKGROUND[j] - desaturated) * 0.42;
    }

    const noise =
      Math.sqrt(-2 * Math.log(random() + 1e-12)) * Math.cos(2 * Math.PI * random());
    const lum = (pixels[i] * 0.3 + pixels[i + 1] * 0.59 + pixels[i + 2] * 0.11) / 255;
    const amount = noise * GRAIN * (0.6 + 0.8 * Math.min(lum * 2, 1));
    pixels[i] += amount;
    pixels[i + 1] += amount;
    pixels[i + 2] += amount;
  }
};

/**
 * A cover-sized canvas with the gradient in `colors` (base and three waves), toned
 * down and grained. `key` fixes its shape and grain: of a few frames (`tries`), the
 * one with the clearest fold (within `within`, when given).
 */
export const paintGradient = (
  colors: RGB[],
  key: string,
  /** a fold wanted here, in particular: an image's alpha (of the gradient's size) */
  within?: Uint8ClampedArray,
  tries = FRAMES_TRIED
) => {
  const seed = hash(key);

  let best: { pixels: Uint8ClampedArray; score: number } | null = null;
  for (let i = 0; i < tries; i++) {
    const pixels = renderMeshFrame(colors, {
      size: SIZE,
      t: 1253106 + ((seed % 100000) + i * 104729) * 37,
    });
    const score = foldScore(pixels, within);
    if (!best || score > best.score) best = { pixels, score };
  }
  finish(best!.pixels, seed);

  const canvas = createCanvas(SIZE, SIZE);
  canvas.getContext("2d").putImageData(new ImageData(best!.pixels, SIZE, SIZE), 0, 0);
  return canvas;
};

/**
 * Renders a mix's cover as a PNG. `key` (the mix's playlist id) fixes the gradient's
 * shape and grain, so a mix keeps its look while its colours follow its albums.
 * `leadArtist` (an artist id), the one the mix is named after, gets the front album.
 * Returns null when none of the mix's album art could be loaded.
 */
export const renderMixCover = async (
  title: string,
  tracks: Track[],
  key: string,
  leadArtist?: string
): Promise<Buffer | null> => {
  const albums = await loadAlbums(tracks, leadArtist);
  if (!albums.length) return null;

  const colors = await gradientColors(albums);
  const canvas = paintGradient(colors, key);
  const ctx = canvas.getContext("2d");

  // a little darker at the top, for the title
  const shade = ctx.createLinearGradient(0, 0, 0, SIZE * 0.45);
  shade.addColorStop(0, "rgba(0,0,0,.35)");
  shade.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // the albums, from the back one at the bottom left climbing towards the top right,
  // the first (the lead artist's) in front at the top, beside a two-line title's
  // short "Mix"
  const albumSize = 230;
  const back = albums.length - 1;
  [...albums].reverse().forEach((album, i) => {
    const depth = albums.length - 1 - i; // 0 = front
    const step = back - depth; // 0 = back
    ctx.save();
    ctx.translate(
      70 + albumSize / 2 + step * 62,
      SIZE - 60 - albumSize / 2 - step * 24
    );
    ctx.rotate(((-8 + depth * 5) * Math.PI) / 180);
    ctx.shadowColor = "rgba(0,0,0,.5)";
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 12;
    ctx.beginPath();
    ctx.roundRect(-albumSize / 2, -albumSize / 2, albumSize, albumSize, 10);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.clip();
    ctx.drawImage(album, -albumSize / 2, -albumSize / 2, albumSize, albumSize);
    ctx.restore();
  });

  // The name (artist, genre, …) only ever takes one line. "Drake Mix" fits whole;
  // otherwise the name gets the first line, made smaller until it fits, and "Mix"
  // the next, at the name's size; at full size when the name had to shrink a lot
  // (under 60%), as so small a "Mix" would be lost.
  const TITLE_SIZE = 92;
  const width = SIZE - 80;
  const fits = (text: string, size: number) => {
    ctx.font = `${WEIGHT} ${size}px ${FONT}`;
    return ctx.measureText(text).width <= width;
  };
  const name = title.replace(/ Mix$/, "");
  let lines: { text: string; size: number }[];
  if (name == title || fits(title, TITLE_SIZE))
    lines = [{ text: title, size: TITLE_SIZE }];
  else {
    let size = TITLE_SIZE;
    while (size > 12 && !fits(name, size)) size--;
    lines = [
      { text: name, size },
      { text: "Mix", size: size < TITLE_SIZE * 0.6 ? TITLE_SIZE : size },
    ];
  }

  // mostly white, with a tinge of the gradient's colours running across the title
  const tint = (color: RGB) => {
    const [r, g, b] = mixRgb([255, 255, 255], color, 0.28).map(Math.round);
    return `rgb(${r},${g},${b})`;
  };
  // baselines: the first line's cap height below the top margin, then 1.05 lines apart
  const baselines: number[] = [];
  lines.forEach((line, i) =>
    baselines.push(i ? baselines[i - 1] + line.size * 1.05 : 44 + line.size * 0.82)
  );
  const lastBaseline = baselines[baselines.length - 1];
  const titleFill = ctx.createLinearGradient(40, 44, SIZE - 40, lastBaseline);
  titleFill.addColorStop(0, tint(colors[1]));
  titleFill.addColorStop(1, tint(colors[2]));
  ctx.fillStyle = titleFill;
  ctx.shadowColor = "rgba(0,0,0,.25)";
  ctx.shadowBlur = 20;
  lines.forEach((line, i) => {
    ctx.font = `${WEIGHT} ${line.size}px ${FONT}`;
    ctx.fillText(line.text, 40, baselines[i]);
  });

  // the logo, small and see-through, in the bottom right corner
  if (fs.existsSync(logoFile)) {
    const logo = await loadImage(logoFile);
    const logoHeight = 44;
    const logoWidth = (logo.width / logo.height) * logoHeight;
    ctx.shadowColor = "rgba(0,0,0,.3)";
    ctx.shadowBlur = 8;
    ctx.drawImage(
      logo,
      SIZE - 28 - logoWidth,
      SIZE - 28 - logoHeight,
      logoWidth,
      logoHeight
    );
  }

  return canvas.toBuffer("image/png");
};
