import { Image, createCanvas, loadImage, registerFont } from "canvas";
import {
  BANNER_SIZE,
  addBannerGrain,
  paintBannerBackground,
} from "./renderMixBanner";
import { gradientColors, mixRgb, paintGradient } from "./renderMixCover";

import { RGB } from "./meshFrame";
import { hash } from "./art";
import fs from "fs";
import path from "path";

// The New Releases mix's cover: nothing padded but "RELEASES" off the bottom (clear of
// the card's rounded corners). "NEW" above "RELEASES" at the bottom ("RELEASES"
// across the whole width), the logo in the top left, and the artists with
// new releases as circles in an upper triangle from the top right corner: rows of n,
// n-1, n-2, …, each lined up on the right. The better the user likes an artist, the
// bigger their circle; the favourite takes the corner and sets the colours: a dark
// gradient with a few of their photo's colours.

const SIZE = 600;
const FONT = "ZyaeCoverBlack";
const WEIGHT = "900";
const fontFile = path.join(process.cwd(), "assets/fonts/Roboto-Black.ttf");
if (fs.existsSync(fontFile))
  registerFont(fontFile, { family: FONT, weight: WEIGHT });
const logoFile = path.join(process.cwd(), "assets/logo/cover-logo.png");

/** the logo, padded like on the mix covers */
const LOGO_PAD = 28;
const LOGO_HEIGHT = 44;
/** the space between "NEW" and "RELEASES", and around the circles */
const GAP = SIZE * 0.025;
/** "RELEASES" sits this far above the bottom, clear of the card's rounded corners
 * (at .03 they cut off the bottom of its R) */
const BOTTOM = SIZE * 0.055;
/** in the mix's cover key: changed when the cover is drawn differently, to redraw it */
export const NEW_RELEASES_COVER_VERSION = "c2";
/** "NEW" is as wide as this share of the cover */
const NEW_WIDTH = 0.7;
/** at most this many in the top row: 15 artists */
const MAX_ROW = 5;
/** how much of the cover the circles aim to cover (less where they do not fit) */
const COVERAGE = 0.4;

export type ReleaseArtist = {
  name: string;
  /** how much the user likes them */
  weight: number;
  /** their picture (a wide banner), or none */
  photo?: string;
  /** their newest release's art: the circle when they have no picture */
  art?: string;
};

/** The artist's picture as a square crop, or their release's art, or nothing. */
const loadArtist = async (artist: ReleaseArtist, size = 300): Promise<Image | null> => {
  const urls = [
    artist.photo?.replace(/=w\d+-h\d+.*$/, `=w${size}-h${size}-p-l90-rj`),
    artist.art,
  ].filter((url): url is string => !!url);
  for (const url of urls) {
    try {
      return await loadImage(url);
    } catch {
      // the next one
    }
  }
  return null;
};

/**
 * Renders the New Releases cover as a PNG. `key` (the playlist's id) fixes the
 * gradient's shape and grain.
 */
export const renderNewReleasesCover = async (
  artists: ReleaseArtist[],
  key: string
): Promise<Buffer> => {
  const shown = [...artists]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, (MAX_ROW * (MAX_ROW + 1)) / 2);
  const images = await Promise.all(shown.map(loadArtist));

  // mostly dark: the base and the widest wave near black (tinted by the favourite),
  // the favourite's two strongest colours as the other waves
  const colors = await gradientColors(images[0] ? [images[0]] : []);
  const dark = mixRgb(colors[0], [8, 9, 10], 0.85);
  const gradient: RGB[] = [dark, colors[1], colors[2], mixRgb(dark, colors[1], 0.15)];
  const canvas = paintGradient(gradient, key);
  const ctx = canvas.getContext("2d");

  // text is placed by its ink, found from its pixels: canvas's text measurements
  // include room around the letters, and nothing here is padded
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
    // from the pen position (x, baseline) to the ink's top left
    return {
      left: minX - size * 0.25,
      top: minY - size * 1.4,
      width: maxX - minX + 1,
      height: maxY - minY + 1,
    };
  };
  const drawInk = (text: string, size: number, x: number, top: number) => {
    const box = ink(text, size);
    ctx.font = `${WEIGHT} ${size}px ${FONT}`;
    ctx.fillText(text, x - box.left, top - box.top);
  };

  // "RELEASES" as large as fits the whole width, just above the bottom edge; "NEW"
  // above it, across NEW_WIDTH of the cover
  const releasesSize = (SIZE / ink("RELEASES", 100).width) * 100;
  const releasesTop = SIZE - BOTTOM - ink("RELEASES", releasesSize).height;
  const newSize = ((SIZE * NEW_WIDTH) / ink("NEW", 100).width) * 100;
  const newTop = releasesTop - GAP - ink("NEW", newSize).height;

  // --- the circles ---
  const logo = fs.existsSync(logoFile) ? await loadImage(logoFile) : null;
  const logoWidth = logo ? (logo.width / logo.height) * LOGO_HEIGHT : 0;
  const logoRight = LOGO_PAD + logoWidth + GAP;
  const logoBottom = LOGO_PAD + LOGO_HEIGHT + GAP;

  // rows of n, n-1, n-2, … (the last may be short)
  let top = 1;
  while ((top * (top + 1)) / 2 < shown.length) top++;
  const rows: number[] = [];
  for (let left = shown.length, r = top; left > 0; r--) {
    rows.push(Math.min(r, left));
    left -= rows[rows.length - 1];
  }
  // who goes where: the favourite in the corner, then outwards diagonal by diagonal
  // (beside it and below it alike), so the big circles are not all in the top row.
  // slot[i]: the artist (index into shown) in the i-th circle, row by row, right to left
  const slots = rows.flatMap((count, row) =>
    Array.from({ length: count }, (_, k) => ({ row, k }))
  );
  const slot: number[] = [];
  slots
    .map((s, i) => ({ ...s, i }))
    .sort((a, b) => a.row + a.k - (b.row + b.k) || a.row - b.row)
    .forEach((s, j) => (slot[s.i] = j));

  // relative sizes, 1 to 1.9 across, by how much the user likes the artist
  const weights = shown.map((artist) => artist.weight);
  const [lo, hi] = [Math.min(...weights), Math.max(...weights)];
  const relative = (w: number) => 1 + 0.9 * (hi > lo ? (w - lo) / (hi - lo) : 1);

  // each circle: left of the one before it in its row, then as high as it goes
  // (against the top edge or a circle above)
  type Circle = { x: number; y: number; r: number };
  const layout = (unit: number) => {
    const placed: Circle[] = [];
    let i = 0;
    for (const count of rows) {
      let edge = SIZE;
      for (let k = 0; k < count; k++, i++) {
        const r = (relative(shown[slot[i]].weight) * unit) / 2;
        const x = edge - r;
        let y = r;
        for (const c of placed) {
          const dx = Math.abs(c.x - x);
          if (dx < r + c.r) y = Math.max(y, c.y + Math.sqrt((r + c.r) ** 2 - dx ** 2));
        }
        placed.push({ x, y, r });
        edge = x - r;
      }
    }
    return placed;
  };
  const fits = (placed: Circle[]) =>
    placed.every((c) => {
      if (c.y + c.r > newTop - GAP || c.x - c.r < 0) return false;
      // clear of the logo: its box's nearest point is further away than the radius
      const nx = Math.min(c.x, logoRight);
      const ny = Math.min(c.y, logoBottom);
      return (c.x - nx) ** 2 + (c.y - ny) ** 2 >= c.r ** 2;
    });
  const coverage = (placed: Circle[]) =>
    placed.reduce((sum, c) => sum + Math.PI * c.r ** 2, 0) / SIZE ** 2;

  // sized to cover COVERAGE of the cover, so few artists get big circles and many
  // get small ones; smaller where that would not fit
  let unit = SIZE / Math.sqrt(coverage(layout(SIZE)) / COVERAGE);
  let placed = layout(unit);
  while (unit > 10 && !fits(placed)) placed = layout((unit *= 0.98));

  placed.forEach(({ x, y, r }, i) => {
    const image = images[slot[i]];
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "#222";
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    if (image) {
      // covering the circle, from near the top of the picture (faces sit high)
      const scale = (r * 2) / Math.min(image.width, image.height);
      const w = image.width * scale;
      const h = image.height * scale;
      ctx.drawImage(image, x - w / 2, y - r - (h - r * 2) * 0.2, w, h);
    }
    ctx.restore();
  });

  // --- the words: off-white with a slight tint of the favourite's colours ---
  const tint = (color: RGB) => {
    const [r, g, b] = mixRgb([255, 255, 255], color, 0.18).map(Math.round);
    return `rgb(${r},${g},${b})`;
  };
  const fill = ctx.createLinearGradient(0, newTop, SIZE, SIZE);
  fill.addColorStop(0, tint(colors[1]));
  fill.addColorStop(1, tint(colors[2]));
  ctx.fillStyle = fill;
  drawInk("NEW", newSize, 0, newTop);
  drawInk("RELEASES", releasesSize, 0, releasesTop);

  if (logo) {
    ctx.shadowColor = "rgba(0,0,0,.3)";
    ctx.shadowBlur = 8;
    ctx.drawImage(logo, LOGO_PAD, LOGO_PAD, logoWidth, LOGO_HEIGHT);
  }

  return canvas.toBuffer("image/png");
};

/** in the banners' file names: changed when they are drawn differently */
export const NEW_RELEASES_BANNER_VERSION = "nr2";

/**
 * The page's banner: no words (the page writes the name), so the artists' circles
 * gather in the clear middle instead, the favourite biggest in the middle and the
 * others around it, nearest first in how much the user likes them; clear of the
 * header's buttons in the top corners. The same colours as the cover.
 */
export const renderNewReleasesBanner = async (
  artists: ReleaseArtist[],
  key: string
): Promise<Buffer> => {
  const S = BANNER_SIZE;
  const shown = [...artists]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, (MAX_ROW * (MAX_ROW + 1)) / 2);
  const images = await Promise.all(shown.map((artist) => loadArtist(artist, 600)));

  const colors = await gradientColors(images[0] ? [images[0]] : []);
  const dark = mixRgb(colors[0], [8, 9, 10], 0.85);
  const canvas = paintBannerBackground(
    [dark, colors[1], colors[2], mixRgb(dark, colors[1], 0.15)],
    key
  );
  const ctx = canvas.getContext("2d");

  const weights = shown.map((artist) => artist.weight);
  const [lo, hi] = [Math.min(...weights), Math.max(...weights)];
  // a narrower range of sizes than the cover's, so they pack evenly
  const relative = (w: number) => 1 + 0.6 * (hi > lo ? (w - lo) / (hi - lo) : 1);

  const middle = { x: S / 2, y: S * 0.42 };
  // the header's buttons, which no circle may cover
  const buttons = [
    { x: S * 0.07, y: S * 0.14 },
    { x: S * 0.93, y: S * 0.14 },
  ];
  const gap = S * 0.025;
  type Circle = { x: number; y: number; r: number };
  // whole circles only, inside a margin, above the title
  const margin = S * 0.04;
  const allowed = ({ x, y, r }: Circle) =>
    y - r > margin &&
    y + r < S * 0.82 &&
    x - r > margin &&
    x + r < S - margin &&
    buttons.every((b) => Math.hypot(b.x - x, b.y - y) > r + S * 0.06);

  // each in turn at the first free spot on a spiral out from the middle (wider than
  // tall, like the space it has); null if one has nowhere to go
  const layout = (unit: number) => {
    const placed: Circle[] = [];
    for (const artist of shown) {
      const r = (relative(artist.weight) * unit) / 2;
      let spot: Circle | null = null;
      for (let t = 0; t < 6000 && !spot; t++) {
        const angle = t * 0.2;
        const reach = t * S * 0.0005;
        const candidate = {
          x: middle.x + Math.cos(angle) * reach * 1.35,
          y: middle.y + Math.sin(angle) * reach,
          r,
        };
        if (
          allowed(candidate) &&
          placed.every((c) => Math.hypot(c.x - candidate.x, c.y - candidate.y) >= c.r + r + gap)
        )
          spot = candidate;
      }
      if (!spot) return null;
      placed.push(spot);
    }
    return placed;
  };

  // as big as they go, up to covering about a third of the banner
  const area = shown.reduce((sum, a) => sum + Math.PI * (relative(a.weight) / 2) ** 2, 0);
  let unit = Math.sqrt((0.34 * S * S) / area);
  let placed = layout(unit);
  while (!placed && unit > 20) placed = layout((unit *= 0.95));

  (placed || []).forEach(({ x, y, r }, i) => {
    const image = images[i];
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.45)";
    ctx.shadowBlur = r * 0.25;
    ctx.shadowOffsetY = r * 0.08;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = "#222";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.clip();
    if (image) {
      // covering the circle, from near the top of the picture (faces sit high)
      const scale = (r * 2) / Math.min(image.width, image.height);
      const w = image.width * scale;
      const h = image.height * scale;
      ctx.drawImage(image, x - w / 2, y - r - (h - r * 2) * 0.2, w, h);
    }
    ctx.restore();
  });

  addBannerGrain(ctx, hash(key));
  return canvas.toBuffer("image/jpeg", { quality: 0.88 });
};
