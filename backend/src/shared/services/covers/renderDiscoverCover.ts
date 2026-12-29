import "./renderNewReleasesCover";
import { Canvas, Image, CanvasRenderingContext2D, createCanvas, loadImage } from "canvas";

import { Logger } from "@/loaders";
import { PlaylistModel } from "@/models";
import { Track } from "@/types";
import { findCutout } from "./artistCutouts";
import fs from "fs";
import { getColors } from "../getColors";
import path from "path";
import { bannerVersion, saveBanner, saveCover } from "./saveCover";
import { BANNER_SIZE } from "./renderMixBanner";

// A Discover playlist's cover: a grainy circle in its genre's colour, filling the cover,
// with one of the playlist's artists cut out in front of it and their name repeated
// faintly behind them; a haze of the colour around it, and the playlist's name at the
// bottom on a fade, tinged with the colours like the mix covers' names. Each of the
// user's Discover playlists has an artist of its own.

const SIZE = 600;
const PAD = 40;
const TITLE_SIZE = 62;
/** the names' line height */
const LINE = 1.1;
/** Roboto's cap height, in ems */
const CAP = 0.711;
/** the playlist's first artists tried for a cutout, in track order */
const ARTISTS_TRIED = 12;

// Roboto Black, registered by the New Releases cover (registering a font file again
// under another name takes it from there)
const FONT = "ZyaeCoverBlack";
const logoFile = path.join(process.cwd(), "assets/logo/cover-logo.png");

type RGB = [number, number, number];
type Theme = { bg: RGB; circle: RGB };

const hexRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const css = ([r, g, b]: RGB, alpha = 1) =>
  `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${alpha})`;

const toHsl = (rgb: RGB): [number, number, number] => {
  const [r, g, b] = rgb.map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max == r ? ((g - b) / d) % 6 : max == g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
};
const fromHsl = (h: number, s: number, l: number): RGB => {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
    : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r, g, b].map((v) => (v + m) * 255) as RGB;
};

// Each genre's colour, for its circle; the background is a very dark shade of it.
const CIRCLES: Record<string, string> = {
  African: "#e0703a",
  Arabic: "#b5835a",
  Blues: "#4a7fd6",
  Indian: "#ff8a3d",
  Brazilian: "#3fbf6e",
  Christian: "#a8c8f0",
  Classical: "#c9b79c",
  Country: "#c8643a",
  Electronic: "#36d6f0",
  Decades: "#f2c94c",
  Family: "#7fd1a0",
  Folk: "#8fae6b",
  "Hip-Hop": "#f2a33a",
  Indie: "#b49ae8",
  "J-Pop": "#ff9e7a",
  Jazz: "#d8b15b",
  "K-Pop": "#c77dff",
  Latin: "#ff6a3d",
  Mandopop: "#e05a6e",
  Metal: "#9aa3ad",
  OPM: "#4fc3f7",
  Pop: "#ff5fa2",
  "R&B": "#e98aa7",
  Caribbean: "#2ec4b6",
  Rock: "#d5261d",
  Soundtracks: "#8c9eff",
};
// the first two, tried out by hand
const BACKGROUNDS: Record<string, string> = { "Hip-Hop": "#17130f", "R&B": "#2e0f27" };

const hash = (text: string) => {
  let h = 2166136261;
  for (const char of text) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  return h >>> 0;
};

/** the background's lightness: dark, but clear of the app's own near-black background */
const BG_LIGHTNESS = 0.17;
/** how much the circle is lightened, to stand out from the lighter background */
const CIRCLE_LIFT = 0.06;

const themeOf = (genre: string): Theme => {
  // a genre without one of its own gets a colour from its name
  const base = CIRCLES[genre] ? hexRgb(CIRCLES[genre]) : fromHsl(hash(genre) % 360, 0.7, 0.62);
  const [h, s, l] = toHsl(base);
  const circle = fromHsl(h, s, Math.min(l + CIRCLE_LIFT, 0.82));
  // a hand-picked background keeps its hue, lifted by as much as the others are
  const [bh, bs, bl] = BACKGROUNDS[genre] ? toHsl(hexRgb(BACKGROUNDS[genre])) : [h, Math.min(s, 0.45), 0.08];
  const bg = fromHsl(bh, bs, bl + BG_LIGHTNESS - 0.08);
  return { bg, circle };
};

/** the cutout cropped to what is in it */
const trim = (image: Image) => {
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let x0 = canvas.width, y0 = canvas.height, x1 = -1, y1 = -1;
  for (let y = 0; y < canvas.height; y++)
    for (let x = 0; x < canvas.width; x++)
      if (data[(y * canvas.width + x) * 4 + 3] > 16) {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x);
        y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
  if (x1 < 0) return null;
  const out = createCanvas(x1 - x0 + 1, y1 - y0 + 1);
  out.getContext("2d").drawImage(canvas, -x0, -y0);
  return out;
};

/** grain on the whole cover, or (with a circle) heavier on the circle alone */
const grain = (
  ctx: CanvasRenderingContext2D,
  amount: number,
  seed: number,
  circle?: { cx: number; cy: number; r: number }
) => {
  // the canvas may be larger than the cover (a banner): the circle scales with it
  const size = ctx.canvas.width;
  const k = size / SIZE;
  const image = ctx.getImageData(0, 0, size, size);
  const { data } = image;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      if (circle && (x - circle.cx * k) ** 2 + (y - circle.cy * k) ** 2 > (circle.r * k) ** 2)
        continue;
      const n = (seed / 4294967296 - 0.5) * amount;
      const i = (y * size + x) * 4;
      data[i] += n; data[i + 1] += n; data[i + 2] += n;
    }
  ctx.putImageData(image, 0, 0);
};

/** The name repeated along rows turned at an angle, each shifted from the last: texture. */
const nameTexture = (ctx: CanvasRenderingContext2D, name: string, cx: number, cy: number, r: number) => {
  const size = 64;
  const unit = `${name.toUpperCase()}   `;
  ctx.save();
  ctx.font = `900 ${size}px ${FONT}`;
  ctx.fillStyle = ctx.strokeStyle = "#fff";
  ctx.lineWidth = size * 0.05; // a little heavier than Black alone
  ctx.lineJoin = "round";
  ctx.globalAlpha = 0.1;
  ctx.textBaseline = "alphabetic";
  const unitWidth = ctx.measureText(unit).width;
  const reach = r * 1.6; // past the circle's edge once turned
  const line = unit.repeat(Math.ceil((2 * reach) / unitWidth) + 2);
  ctx.translate(cx, cy);
  ctx.rotate((-18 * Math.PI) / 180);
  const lineHeight = size * CAP * 1.35;
  for (let i = 0, y = -reach; y < reach + lineHeight; i++, y += lineHeight) {
    const x = -reach - unitWidth + ((i * unitWidth * 0.38) % unitWidth);
    ctx.fillText(line, x, y);
    ctx.strokeText(line, x, y);
  }
  ctx.restore();
};

/**
 * The name: one line if it fits at full size; else two, split where the lines come out
 * most even, made smaller until both fit.
 */
const layoutTitle = (ctx: CanvasRenderingContext2D, title: string) => {
  const width = (text: string, size: number) => {
    ctx.font = `900 ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  };
  const max = SIZE - 2 * PAD;
  if (width(title, TITLE_SIZE) <= max) return { lines: [title], size: TITLE_SIZE };
  const words = title.split(/\s+/);
  let lines = [title];
  let widest = Infinity;
  for (let i = 1; i < words.length; i++) {
    const split = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const w = Math.max(...split.map((line) => width(line, TITLE_SIZE)));
    if (w < widest) [lines, widest] = [split, w];
  }
  let size = TITLE_SIZE;
  while (size > 12 && Math.max(...lines.map((line) => width(line, size))) > max) size--;
  return { lines, size };
};

export const renderDiscoverCover = async (
  title: string,
  genre: string,
  artist: { name: string; cutout: Canvas } | null,
  seed: string,
  /** the page's banner: twice the size, without the name (the page writes it) */
  banner = false
) => {
  const theme = themeOf(genre);
  const scale = banner ? BANNER_SIZE / SIZE : 1;
  const canvas = createCanvas(SIZE * scale, SIZE * scale);
  const ctx = canvas.getContext("2d");
  // drawn in the cover's units
  ctx.scale(scale, scale);
  const cx = SIZE / 2, cy = SIZE / 2, r = SIZE / 2;
  const disc = () => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  };
  const { lines, size } = layoutTitle(ctx, title);

  ctx.fillStyle = css(theme.bg);
  ctx.fillRect(0, 0, SIZE, SIZE);

  // a soft haze of the circle's colour around it, eased so it has no edge
  const haze = ctx.createRadialGradient(cx, cy, r * 0.9, cx, cy, r * 1.45);
  for (let k = 0; k <= 8; k++) haze.addColorStop(k / 8, css(theme.circle, 0.3 * (1 - k / 8) ** 2));
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // the circle, with the artist's name (or the genre's, without an artist) behind
  ctx.save();
  disc();
  ctx.clip();
  ctx.fillStyle = css(theme.circle);
  ctx.fillRect(0, 0, SIZE, SIZE);
  nameTexture(ctx, artist?.name || genre, cx, cy, r);
  ctx.restore();
  grain(ctx, 48, hash(seed), { cx, cy, r });

  // the artist, standing on the bottom edge, inside the circle
  if (artist) {
    const { cutout } = artist;
    const k = Math.min((SIZE * 0.92) / cutout.width, (SIZE - 70) / cutout.height);
    const w = cutout.width * k, h = cutout.height * k;
    ctx.save();
    disc();
    ctx.clip();
    ctx.drawImage(cutout, (SIZE - w) / 2, SIZE - h, w, h);
    ctx.restore();
  }

  if (banner) {
    // a little darker under the header's buttons
    const shade = ctx.createLinearGradient(0, 0, 0, SIZE * 0.3);
    shade.addColorStop(0, "rgba(0,0,0,.3)");
    shade.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, SIZE, SIZE * 0.3);
    grain(ctx, 9, hash(seed) ^ 0x5bd1e995);
    return canvas.toBuffer("image/jpeg", { quality: 0.9 });
  }

  // the fade under the name: from higher up for a two-line name, so both lines sit on it
  const from = lines.length == 2 ? SIZE * 0.3 : SIZE * 0.55;
  const shade = ctx.createLinearGradient(0, from, 0, SIZE);
  for (let i = 0; i <= 10; i++) {
    const x = i / 10;
    shade.addColorStop(x, css(theme.bg, x * x * (3 - 2 * x) * 0.92 + (x == 1 ? 0.08 : 0)));
  }
  ctx.fillStyle = shade;
  ctx.fillRect(0, from, SIZE, SIZE - from);
  grain(ctx, 9, hash(seed) ^ 0x5bd1e995);

  // the name: mostly white, tinged with the circle's colour and its neighbour's
  const tint = (rgb: RGB) => css(rgb.map((v) => v + (255 - v) * 0.72) as RGB);
  const [h, s, l] = toHsl(theme.circle);
  const bottom = SIZE - PAD;
  const top = bottom - (lines.length - 1) * size * LINE - size * CAP;
  const fill = ctx.createLinearGradient(PAD, top, SIZE - PAD, bottom);
  fill.addColorStop(0, tint(theme.circle));
  fill.addColorStop(1, tint(fromHsl(h + 40, s, l)));
  ctx.save();
  ctx.fillStyle = fill;
  ctx.font = `900 ${size}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.shadowColor = "rgba(0,0,0,.25)";
  ctx.shadowBlur = 20;
  lines.forEach((line, i) =>
    ctx.fillText(line, SIZE / 2, bottom - (lines.length - 1 - i) * size * LINE)
  );
  ctx.restore();

  if (fs.existsSync(logoFile)) {
    const logo = await loadImage(logoFile);
    const logoHeight = 44;
    ctx.drawImage(logo, 28, 26, (logo.width / logo.height) * logoHeight, logoHeight);
  }

  return canvas.toBuffer("image/png");
};

/**
 * The look of Discover covers: changed when they are drawn differently, so the covers
 * drawn before are drawn again (see upgradeCovers). Starts their keys.
 */
export const DISCOVER_COVER_VERSION = "v2";
/** in the banners' file names: changed when they are drawn differently */
export const DISCOVER_BANNER_VERSION = "disc1";

/** the artist a Discover cover was drawn with, from its key ("version|genre|title|artist") */
export const discoverCoverArtist = (key?: string) =>
  key ? key.slice(key.lastIndexOf("|") + 1) : "";

/**
 * Draws the Discover playlist's cover, with the first of its artists (in track order)
 * that has a cutout and is not on another of the user's Discover covers (`taken`, by
 * lowercase name); the artist it had before stays if it still can. Nothing is drawn
 * if the cover is already that. The playlist is not saved.
 */
export const updateDiscoverCover = async (
  playlist: InstanceType<typeof PlaylistModel>,
  genre: string,
  taken: Set<string>
) => {
  const names: string[] = [];
  for (const track of playlist.tracks as Track[])
    for (const artist of track.artists || [])
      if (artist.name && !names.some((name) => name.toLowerCase() == artist.name.toLowerCase()))
        names.push(artist.name);
  const free = names
    .slice(0, ARTISTS_TRIED)
    .filter((name) => !taken.has(name.toLowerCase()));

  const previous = playlist.cover?.kind == "discover" ? discoverCoverArtist(playlist.cover.key) : "";
  const prefix = `${DISCOVER_COVER_VERSION}|${genre}|${playlist.title}|`;
  if (
    previous &&
    free.includes(previous) &&
    playlist.cover?.key == prefix + previous &&
    bannerVersion(playlist.banner) == DISCOVER_BANNER_VERSION
  )
    return;

  try {
    let artist: { name: string; cutout: Canvas } | null = null;
    for (const name of previous && free.includes(previous) ? [previous, ...free] : free) {
      const url = await findCutout(name);
      if (!url) continue;
      try {
        const cutout = trim(await loadImage(url));
        if (cutout) {
          artist = { name, cutout };
          break;
        }
      } catch {
        // its image did not load: the next artist
      }
    }

    const key = prefix + (artist?.name || "");
    if (
      playlist.cover?.kind == "discover" &&
      playlist.cover.key == key &&
      bannerVersion(playlist.banner) == DISCOVER_BANNER_VERSION
    )
      return;
    playlist.banner = await saveBanner(
      playlist.id,
      await renderDiscoverCover(playlist.title, genre, artist, playlist.id, true),
      DISCOVER_BANNER_VERSION
    );
    if (playlist.cover?.kind == "discover" && playlist.cover.key == key) return;
    const png = await renderDiscoverCover(playlist.title, genre, artist, playlist.id);
    const url = await saveCover(playlist.id, png);
    playlist.thumbnails = [{ url, width: SIZE, height: SIZE }];
    playlist.palette = await getColors(`data:image/png;base64,${png.toString("base64")}`);
    playlist.cover = { kind: "discover", key };
  } catch (err) {
    Logger.error(`Discover cover for ${playlist.id} failed: ${err}`);
  }
};
