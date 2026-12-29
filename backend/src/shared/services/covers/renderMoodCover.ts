import "./renderNewReleasesCover";
import { Canvas, CanvasRenderingContext2D, Image, createCanvas, loadImage } from "canvas";
import { gradientColors, paintGradient } from "./renderMixCover";
import fs from "fs";
import path from "path";
import { segmentSubject } from "./segmentSubject";

import { Logger } from "@/loaders";
import { PlaylistModel, TasteProfileModel } from "@/models";
import { RGB } from "./meshFrame";
import { findArtistPhoto } from "./artistCutouts";
import { getColors } from "../getColors";
import { BANNER_SIZE } from "./renderMixBanner";
import { bannerVersion, saveBanner, saveCover } from "./saveCover";

// A daily mood's cover: a photo of one of its artists (from TheAudioDB) across the
// whole cover, the mood's name in the top left corner and its number in the bottom
// right, both large and flush with the edges (nothing padded), as the New Releases
// cover's words are. Darkened in those corners, and the words coloured from the photo
// (lightened until they stand out from what is behind them), so they read on any photo.

const SIZE = 600;
// the see-through logo, as on the mixes' covers
const logoFile = path.join(process.cwd(), "assets/logo/cover-logo.png");
// registered by renderNewReleasesCover
const FONT = "ZyaeCoverBlack";
const WEIGHT = "900";
/** the name at most this tall (its capitals), on one line or two */
const NAME_MAX = SIZE * 0.16;
/** below this (its capitals' height), a long name goes onto two lines */
const NAME_ONE_LINE_MIN = SIZE * 0.1;
/** the name sits this far down, clear of the card's rounded corner (as the New
 * Releases cover's words are) */
const NAME_TOP = SIZE * 0.055;
/** the name goes behind the artist when they hide this much of it: at least a little
 * (else it isn't seen to), and not so much it can't be read */
const MIN_HIDDEN = 0.05;
const MAX_HIDDEN = 0.35;
/** a letter this hidden is lost: a line can be read around a few (not many, nor many
 * in a row) */
const LETTER_LOST = 0.85;
const MAX_LOST_RUN = 2;
const MAX_LOST_SHARE = 0.3;
/** the name's lines take at most this much of the cover's height */
const NAME_MAX_HEIGHT = SIZE * 0.36;
/** the number is as tall as this share of the cover */
const NUMBER_HEIGHT = 0.55;
/** in the cover's key: changed when covers are drawn differently, to redraw them */
const MOOD_COVER_VERSION = "m15";
/** frames of the mesh tried for the number, for one with a fold through it */
const NUMBER_FRAMES = 14;
/** the number's lightness spans this much (its fold's light against its dark) */
const NUMBER_LIGHTNESS_BAND = 0.3;
/** how far the number stands out from its corner (WCAG contrast) */
const NUMBER_CONTRAST = 3;
/** in the banners' file names: changed when they are drawn differently */
export const MOOD_BANNER_VERSION = "mood2";
/** the mood's artists tried, in order, for one TheAudioDB has a photo of */
const ARTISTS_TRIED = 3;

/** where the text's ink is from its pen position (x, baseline): canvas's measurements
 * include room around the letters, and nothing here is padded */
const ink = (text: string, size: number) => {
  const w = Math.ceil(size * text.length * 1.5);
  const h = Math.ceil(size * 2);
  const probe = createCanvas(w, h).getContext("2d");
  probe.font = `${WEIGHT} ${size}px ${FONT}`;
  probe.fillText(text, size * 0.25, size * 1.4);
  const { data } = probe.getImageData(0, 0, w, h);
  let minX = w, maxX = -1, minY = h, maxY = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 127) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
  return {
    left: minX - size * 0.25,
    top: minY - size * 1.4,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
};

// --- colours: the photo's own, lightened until they stand out (WCAG contrast) ---
const luminance = ([r, g, b]: RGB) => {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const contrast = (a: number, b: number) =>
  (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

const toHsl = ([r, g, b]: RGB) => {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max == min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max == R ? (G - B) / d + (G < B ? 6 : 0) : max == G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h / 6, s, l];
};
const fromHsl = (h: number, s: number, l: number): RGB => {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
};

/** the colour, as light as it needs to be to stand out from a background this bright */
const readable = (color: RGB, behind: number, ratio = 4.5): RGB => {
  const [h, s] = toHsl(color);
  // colourful, but not neon
  const saturation = Math.min(Math.max(s, 0.35), 0.75);
  for (let l = Math.max(toHsl(color)[2], 0.55); l <= 0.96; l += 0.01) {
    const candidate = fromHsl(h, saturation, l);
    if (contrast(luminance(candidate), behind) >= ratio) return candidate;
  }
  return fromHsl(h, saturation * 0.5, 0.96);
};

/** how bright a part of the canvas is: its brighter pixels, which the words must beat */
const brightness = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
) => {
  const { data } = ctx.getImageData(
    Math.max(0, Math.floor(x)),
    Math.max(0, Math.floor(y)),
    Math.max(1, Math.ceil(w)),
    Math.max(1, Math.ceil(h))
  );
  const values: number[] = [];
  for (let i = 0; i < data.length; i += 4 * 7)
    values.push(luminance([data[i], data[i + 1], data[i + 2]]));
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length * 0.85)] ?? 0;
};
const css = ([r, g, b]: RGB) => `rgb(${r},${g},${b})`;

/** a point of the name's ink, and which letter (of which line) it is in */
type InkPoint = [x: number, y: number, letter: number];
/** a line of the name: its top and bottom, and where each of its letters starts */
type LineBox = { top: number; bottom: number; starts: number[] };

/** the name's ink: where its pixels are (every few), to see how much of it a framing
 * hides, and of each letter */
const inkPoints = (layer: Canvas, lines: LineBox[]) => {
  const { data } = layer.getContext("2d").getImageData(0, 0, SIZE, SIZE);
  const points: InkPoint[] = [];
  for (let y = 0; y < SIZE; y += 3) {
    const line = lines.findIndex(({ top, bottom }) => y >= top - 2 && y <= bottom + 2);
    if (line < 0) continue;
    const { starts } = lines[line];
    for (let x = 0; x < SIZE; x += 3)
      if (data[(y * SIZE + x) * 4 + 3] > 127) {
        let letter = 0;
        while (letter + 1 < starts.length && starts[letter + 1] <= x) letter++;
        points.push([x, y, line * 1000 + letter]);
      }
  }
  return points;
};

type Framing = { zoom: number; x: number; y: number };

/**
 * How to frame the photo (zoomed in, and which part of it shown) so the artist reaches
 * into the name, without hiding so much of it that it can't be read: the least zoom
 * that does, nearest the usual framing. Null when none does (the name then goes in
 * front of them).
 */
const frameSubject = (
  mask: Uint8ClampedArray,
  points: InkPoint[],
  usual: { x: number; y: number }
): Framing | null => {
  // the top of the artist (the first row they fill a little of): never cut off
  let top = 0;
  for (; top < SIZE; top++) {
    let row = 0;
    for (let x = 0; x < SIZE; x++) row += mask[(top * SIZE + x) * 4 + 3] > 127 ? 1 : 0;
    if (row > SIZE * 0.02) break;
  }
  /** how much of the name a framing hides, and whether what is left can be read */
  const hiddenBy = ({ zoom, x, y }: Framing) => {
    let hidden = 0;
    const pieces = new Map<number, [hidden: number, all: number]>();
    for (const [px, py, piece] of points) {
      const mx = Math.min(SIZE - 1, (x + px / zoom) | 0);
      const my = Math.min(SIZE - 1, (y + py / zoom) | 0);
      const covered = mask[(my * SIZE + mx) * 4 + 3] / 255;
      hidden += covered;
      const sums = pieces.get(piece) ?? [0, 0];
      sums[0] += covered;
      sums[1]++;
      pieces.set(piece, sums);
    }
    // each line, its letters' lost or not (in order)
    const lines = new Map<number, boolean[]>();
    for (const [piece, [covered, all]] of [...pieces].sort(([a], [b]) => a - b)) {
      if (all < 4) continue;
      const line = Math.floor(piece / 1000);
      lines.set(line, [...(lines.get(line) ?? []), covered / all > LETTER_LOST]);
    }
    const readable = [...lines.values()].every((letters) => {
      let run = 0, longest = 0, lost = 0;
      for (const gone of letters) {
        run = gone ? run + 1 : 0;
        longest = Math.max(longest, run);
        if (gone) lost++;
      }
      return longest <= MAX_LOST_RUN && lost <= letters.length * MAX_LOST_SHARE;
    });
    return { all: hidden / Math.max(points.length, 1), readable };
  };

  // they hide too much of it as the photo is: zoomed in they would hide more, or be
  // moved about in the cover for it
  const as = hiddenBy({ zoom: 1, ...usual });
  if (as.all > MAX_HIDDEN || !as.readable) return null;

  let best: { framing: Framing; score: number } | null = null;
  for (const zoom of [1, 1.1, 1.2, 1.3, 1.4]) {
    const room = SIZE - SIZE / zoom;
    for (let i = 0; i <= 8; i++)
      for (let j = 0; j <= 4; j++) {
        const framing = { zoom, x: (room * j) / 4, y: (room * i) / 8 };
        if (zoom == 1) Object.assign(framing, usual);
        // the top of their head stays in (unless the photo cuts it off already)
        if (top > 0 && framing.y > top - SIZE * 0.01) continue;
        const { all: hidden, readable } = hiddenBy(framing);
        if (hidden < MIN_HIDDEN || hidden > MAX_HIDDEN || !readable) continue;
        const score =
          (zoom - 1) * 4 +
          Math.abs(framing.x - usual.x) / SIZE +
          Math.abs(framing.y - usual.y) / SIZE +
          Math.abs(hidden - 0.2);
        if (!best || score < best.score) best = { framing, score };
        if (zoom == 1) break;
      }
  }
  return best?.framing ?? null;
};

/**
 * Renders a daily mood's cover as a PNG: `photo` (or else dark) behind its name and
 * number; and its page's banner (a JPEG): the same, without the name.
 */
export const renderMoodCover = async (
  photo: Image | null,
  title: string,
  number: number
) => {
  // --- where the words go ---
  // the name, in capitals: one line, as large as fits (up to NAME_MAX); when that is
  // small, two lines (split where they are most even) at the size that fits both
  const name = title.toUpperCase();
  const capHeight = (size: number) => ink("H", size).height;
  const sizeFor = (text: string) => {
    const size = ((SIZE / ink(text, 100).width) * 100) | 0;
    return Math.min(size, (NAME_MAX / capHeight(100)) * 100);
  };
  let lines = [name];
  let nameSize = sizeFor(name);
  const words = name.split(" ");
  if (capHeight(nameSize) < NAME_ONE_LINE_MIN && words.length > 1) {
    let best = { lines, size: nameSize };
    for (let i = 1; i < words.length; i++) {
      const split = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
      const size = Math.min(...split.map(sizeFor));
      if (size > best.size) best = { lines: split, size };
    }
    ({ lines, size: nameSize } = best);
  }
  const lineGap = capHeight(nameSize) * 0.22;
  const nameBlock = () =>
    lines.reduce((h, line) => h + ink(line, nameSize).height, 0) +
    lineGap * (lines.length - 1);
  while (nameBlock() > NAME_MAX_HEIGHT) {
    nameSize *= 0.95;
  }
  const nameWidth = Math.max(...lines.map((line) => ink(line, nameSize).width));

  // the name: its ink against the left edge, NAME_TOP down, line under line (filled
  // once its colours are known)
  const nameLayer = createCanvas(SIZE, SIZE);
  const n = nameLayer.getContext("2d");
  n.font = `${WEIGHT} ${nameSize}px ${FONT}`;
  const lineBoxes: LineBox[] = [];
  const writeName = () => {
    let top = NAME_TOP;
    lineBoxes.length = 0;
    for (const line of lines) {
      const box = ink(line, nameSize);
      n.fillText(line, -box.left, top - box.top);
      const starts = [...line].map((_, i) => n.measureText(line.slice(0, i)).width - box.left);
      lineBoxes.push({ top, bottom: top + box.height, starts });
      top += box.height + lineGap;
    }
  };
  writeName();

  const text = String(number);
  const numberSize = ((SIZE * NUMBER_HEIGHT) / ink(text, 100).height) * 100;
  const digits = ink(text, numberSize);

  // --- the photo, and the artist in it ---
  // covering the cover, from near the top of the photo (faces sit high)
  const base = createCanvas(SIZE, SIZE);
  const b = base.getContext("2d");
  b.fillStyle = "#111214";
  b.fillRect(0, 0, SIZE, SIZE);
  if (photo) {
    const scale = SIZE / Math.min(photo.width, photo.height);
    const w = photo.width * scale;
    const h = photo.height * scale;
    b.drawImage(photo, (SIZE - w) / 2, -(h - SIZE) * 0.2, w, h);
  }
  const mask = photo ? await segmentSubject(base) : null;
  const framing = mask
    ? frameSubject(
        mask.getContext("2d").getImageData(0, 0, SIZE, SIZE).data,
        inkPoints(nameLayer, lineBoxes),
        { x: 0, y: 0 }
      )
    : null;

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");
  const { zoom, x, y } = framing ?? { zoom: 1, x: 0, y: 0 };
  ctx.drawImage(base, x, y, SIZE / zoom, SIZE / zoom, 0, 0, SIZE, SIZE);

  // darker towards the corners with the words, a little darker all over
  ctx.fillStyle = "rgba(0,0,0,.12)";
  ctx.fillRect(0, 0, SIZE, SIZE);
  // from each word's corner, reaching past the word
  const corner = (cx: number, cy: number, radius: number, alpha: number) => {
    const shade = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    shade.addColorStop(0, `rgba(0,0,0,${alpha})`);
    shade.addColorStop(0.55, `rgba(0,0,0,${alpha * 0.7})`);
    shade.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, SIZE, SIZE);
  };
  corner(0, 0, SIZE * 0.7, 0.55);
  corner(SIZE, SIZE, SIZE * 0.95, 0.7);

  // the artist, cut out of the photo as it is now (shaded): drawn again over the name,
  // so the name goes behind them
  let person: Canvas | null = null;
  if (mask && framing) {
    person = createCanvas(SIZE, SIZE);
    const p = person.getContext("2d");
    p.drawImage(canvas, 0, 0);
    p.globalCompositeOperation = "destination-in";
    p.drawImage(mask, x, y, SIZE / zoom, SIZE / zoom, 0, 0, SIZE, SIZE);
  }

  // --- their colours: the photo's, each light enough for what is behind it ---
  const colors: RGB[] = photo
    ? await gradientColors([photo])
    : [[255, 255, 255], [200, 200, 210], [210, 200, 200], [220, 220, 220]];
  const nameBehind = brightness(ctx, 0, NAME_TOP, nameWidth, nameBlock());
  const numberBehind = brightness(
    ctx,
    SIZE - digits.width,
    SIZE - digits.height,
    digits.width,
    digits.height
  );
  const behind = Math.max(nameBehind, numberBehind);
  const pick = (i: number) => readable(colors[i % colors.length], behind);
  const [first, second] = [pick(1), pick(2)];

  const fill = n.createLinearGradient(0, 0, SIZE, SIZE);
  fill.addColorStop(0, css(first));
  fill.addColorStop(1, css(second));
  n.fillStyle = fill;
  writeName();
  if (person) {
    // the artist's soft shadow, falling on the name only
    n.globalCompositeOperation = "source-atop";
    n.shadowColor = "rgba(0,0,0,.4)";
    n.shadowBlur = 16;
    n.drawImage(person, 0, 0);
    n.shadowColor = "transparent";
  }

  // soft shadows, for light photos
  ctx.shadowColor = "rgba(0,0,0,.3)";
  ctx.shadowBlur = 30;
  ctx.drawImage(nameLayer, 0, 0);
  ctx.shadowColor = "transparent";
  if (person) ctx.drawImage(person, 0, 0);

  // the number: its ink against the bottom and right edges, filled with a mesh
  // gradient (as the mixes' covers are) of the photo's colours, all light enough;
  // drawn `scale` times the cover's size (for the banner)
  const digitsAt = (scale: number) => {
    const layer = createCanvas(SIZE * scale, SIZE * scale);
    const d = layer.getContext("2d");
    d.font = `${WEIGHT} ${numberSize * scale}px ${FONT}`;
    d.fillText(
      text,
      (SIZE - digits.width - digits.left) * scale,
      (SIZE - digits.height - digits.top) * scale
    );
    return layer;
  };
  // the photo's colours, set apart in lightness (a dark base, light waves): the fold
  // is where they meet, and colours alike would hide it; all moved up into a light
  // band below
  const meshColors = [0.15, 0.55, 0.75, 0.92].map((l, i) => {
    const [h, sat] = toHsl(colors[i % colors.length]);
    // black and white photos stay so
    return fromHsl(h, sat < 0.08 ? sat : Math.min(Math.max(sat, 0.3), 0.8), l);
  });
  // of more frames than a mix's cover, the one folding most inside the digits: a
  // "wrinkle" across the number
  const mesh = paintGradient(
    meshColors,
    `${title}|${number}`,
    digitsAt(1).getContext("2d").getImageData(0, 0, SIZE, SIZE).data,
    NUMBER_FRAMES
  );
  // (against its own corner; at its size, 3:1 is enough: WCAG's for large text)
  const needed = NUMBER_CONTRAST * (numberBehind + 0.05) - 0.05;
  const paintNumber = (scale: number) => {
    const layer = digitsAt(scale);
    const d = layer.getContext("2d");
    const size = SIZE * scale;
    d.globalCompositeOperation = "source-in";
    d.drawImage(mesh, 0, 0, size, size);
    // the mesh comes out darker than its colours (it is made for backgrounds): its
    // lightness moved up into a band light enough to stand out, its darkest at the
    // band's bottom and its lightest at the top, so the fold (light against dark) stays
    const pixels = d.getImageData(0, 0, size, size);
    const px = pixels.data;
    const hsl: [number, number, number, number][] = [];
    for (let i = 0; i < px.length; i += 4)
      if (px[i + 3])
        hsl.push([i, ...(toHsl([px[i], px[i + 1], px[i + 2]]) as [number, number, number])]);
    let darkest = 1, lightest = 0;
    for (const [, , , l] of hsl) {
      darkest = Math.min(darkest, l);
      lightest = Math.max(lightest, l);
    }
    const span = Math.max(lightest - darkest, 1e-6);
    const lightness = (bottom: number, l: number) =>
      Math.min(0.98, bottom + ((l - darkest) / span) * NUMBER_LIGHTNESS_BAND);
    // the lowest band all of it stands out in (a few stragglers lifted on their own)
    let [lo, hi] = [0, 1];
    for (let step = 0; step < 12; step++) {
      const mid = (lo + hi) / 2;
      let short = 0;
      for (let k = 0; k < hsl.length; k += scale * scale) {
        const [, h, sat, l] = hsl[k];
        if (luminance(fromHsl(h, sat, lightness(mid, l))) < needed) short++;
      }
      if (short <= (hsl.length / (scale * scale)) * 0.02) hi = mid;
      else lo = mid;
    }
    for (const [i, h, sat, l] of hsl) {
      let target = lightness(hi, l);
      if (luminance(fromHsl(h, sat, target)) < needed) {
        let [a, b] = [target, 1];
        for (let step = 0; step < 10; step++) {
          const mid = (a + b) / 2;
          if (luminance(fromHsl(h, sat, mid)) >= needed) b = mid;
          else a = mid;
        }
        target = b;
      }
      [px[i], px[i + 1], px[i + 2]] = fromHsl(h, sat, target);
    }
    d.putImageData(pixels, 0, 0);
    return layer;
  };
  ctx.shadowColor = "rgba(0,0,0,.18)";
  ctx.shadowBlur = 16;
  ctx.drawImage(paintNumber(1), 0, 0);

  // the logo, small and see-through, in the bottom left corner (as on the mixes'
  // covers, which have it in the bottom right)
  if (fs.existsSync(logoFile)) {
    const logo = await loadImage(logoFile);
    const logoHeight = 44;
    const logoWidth = (logo.width / logo.height) * logoHeight;
    ctx.shadowColor = "rgba(0,0,0,.3)";
    ctx.shadowBlur = 8;
    ctx.drawImage(logo, 28, SIZE - 28 - logoHeight, logoWidth, logoHeight);
    ctx.shadowColor = "transparent";
  }

  // the banner: the photo and the number, without the name (the page writes it)
  const scale = BANNER_SIZE / SIZE;
  const banner = createCanvas(BANNER_SIZE, BANNER_SIZE);
  const bctx = banner.getContext("2d");
  bctx.drawImage(base, x, y, SIZE / zoom, SIZE / zoom, 0, 0, BANNER_SIZE, BANNER_SIZE);
  // a little darker under the header's buttons, and in the number's corner
  const top = bctx.createLinearGradient(0, 0, 0, BANNER_SIZE * 0.3);
  top.addColorStop(0, "rgba(0,0,0,.3)");
  top.addColorStop(1, "rgba(0,0,0,0)");
  bctx.fillStyle = top;
  bctx.fillRect(0, 0, BANNER_SIZE, BANNER_SIZE * 0.3);
  const shade = bctx.createRadialGradient(
    BANNER_SIZE, BANNER_SIZE, 0, BANNER_SIZE, BANNER_SIZE, BANNER_SIZE * 0.95
  );
  shade.addColorStop(0, "rgba(0,0,0,.7)");
  shade.addColorStop(0.55, "rgba(0,0,0,.49)");
  shade.addColorStop(1, "rgba(0,0,0,0)");
  bctx.fillStyle = shade;
  bctx.fillRect(0, 0, BANNER_SIZE, BANNER_SIZE);
  bctx.shadowColor = "rgba(0,0,0,.18)";
  bctx.shadowBlur = 16 * scale;
  bctx.drawImage(paintNumber(scale), 0, 0);

  return {
    cover: canvas.toBuffer("image/png"),
    banner: banner.toBuffer("image/jpeg", { quality: 0.9 }),
  };
};

/**
 * Gives a daily mood's playlist its cover: the first of `artists` with a photo on
 * TheAudioDB (else `fallback`, the art of one of its tracks), its name (the playlist's
 * title) and its number. Redrawn
 * only when one of those changes.
 */
export const updateMoodCover = async (
  playlist: InstanceType<typeof PlaylistModel>,
  artists: string[],
  number: number,
  fallback?: string
) => {
  try {
    let photo: Image | null = null;
    let source = "";
    const urls: string[] = [];
    for (const name of artists.slice(0, ARTISTS_TRIED)) {
      const url = await findArtistPhoto(name);
      if (url) urls.push(url);
    }
    if (fallback) urls.push(fallback);
    for (const url of urls) {
      try {
        photo = await loadImage(url);
        source = url;
        break;
      } catch {
        // did not load: the next one
      }
    }

    const key = `${MOOD_COVER_VERSION}|${number}|${playlist.title}|${source}`;
    if (
      playlist.cover?.kind == "mood" &&
      playlist.cover.key == key &&
      bannerVersion(playlist.banner) == MOOD_BANNER_VERSION
    )
      return;
    const { cover: png, banner } = await renderMoodCover(photo, playlist.title, number);
    playlist.banner = await saveBanner(playlist.id, banner, MOOD_BANNER_VERSION);
    playlist.thumbnails = [
      { url: await saveCover(playlist.id, png), width: SIZE, height: SIZE },
    ];
    playlist.palette = await getColors(`data:image/png;base64,${png.toString("base64")}`);
    playlist.cover = { kind: "mood", key };
  } catch (err) {
    Logger.error(`Mood cover for ${playlist.id} failed: ${err}`);
  }
};

/**
 * Daily moods with a cover or banner drawn the old way (or none of this kind) get the
 * current ones, at start: without it they would wait for the next day's moods. Their
 * descriptions too.
 */
export const upgradeMoodCovers = async () => {
  try {
    const profiles = await TasteProfileModel.find(
      { "dailyMoods.moods.0": { $exists: true } },
      { "dailyMoods.moods": 1 }
    ).lean();
    for (const profile of profiles)
      for (const [i, mood] of (profile.dailyMoods?.moods || []).entries()) {
        const playlist = await PlaylistModel.findById(mood.playlistId);
        if (!playlist) continue;
        const description = `Your Daily Mood #${i + 1}`;
        if (
          playlist.cover?.kind == "mood" &&
          playlist.cover.key?.startsWith(`${MOOD_COVER_VERSION}|`) &&
          bannerVersion(playlist.banner) == MOOD_BANNER_VERSION &&
          playlist.description == description
        )
          continue;
        playlist.description = description;
        await updateMoodCover(
          playlist,
          mood.artists,
          i + 1,
          playlist.tracks[0]?.thumbnails?.at(-1)?.url
        );
        await playlist.save();
      }
  } catch (err) {
    Logger.error(`Upgrading mood covers failed: ${err}`);
  }
};
