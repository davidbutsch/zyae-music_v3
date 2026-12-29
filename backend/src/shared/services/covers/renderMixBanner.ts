import {
  CanvasRenderingContext2D,
  Image,
  ImageData,
  createCanvas,
  loadImage,
} from "canvas";
import { RGB, renderMeshFrame } from "./meshFrame";
import { gradientColors } from "./renderMixCover";

import { Track } from "@/types";
import { hash } from "./art";

// A mix's banner: the art across the top of its page on phones. The cover's gradient
// and its albums, without the name (the page writes it under the banner), laid out
// for where the banner is seen:
//
// - it is shown about square (full width, about half the screen's height), cropped a
//   little at the sides on narrow phones;
// - the header's back and menu buttons sit over its top corners (the top ~20%);
// - the page's title, subtitle and pills cover its bottom ~20%, and it fades out
//   towards the bottom (half see-through by the middle).
//
// So what matters (the lead album) sits in the clear band in the upper middle, and the
// rest may run under the header and the title. Drawn at 1200 px, about the phone's own
// pixels, with the albums loaded large enough to stay sharp at their size.

/** banners are this many pixels square */
export const BANNER_SIZE = 1200;
const SIZE = BANNER_SIZE;
/** the app's background (#111414), as on the covers */
const BACKGROUND: RGB = [17, 20, 20];
const GRAIN = 6;
/** where the lead album's middle sits, down the banner */
const MIDDLE = 0.43;

export type MixBannerStyle = "fan" | "scatter" | "wall";
/** the style the mixes' banners are drawn in */
export const MIX_BANNER_STYLE: MixBannerStyle = "fan";
/**
 * In the banner's file name; changed when banners are drawn differently, so the ones
 * drawn before are drawn again (see backfillPlaylistBanners)
 */
export const MIX_BANNER_VERSION = `${MIX_BANNER_STYLE}2`;

const random = (seed: number) => {
  let state = seed || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
};

const SIZED = /googleusercontent\.com\/.*=w\d+-h\d+/;
const largestUrl = (track: Track) =>
  [...(track.thumbnails || [])].sort((a, b) => Number(b.width) - Number(a.width))[0]
    ?.url || "";

/**
 * Up to `max` albums, the lead artist's first: one per artist first, then other albums
 * of the same artists to fill up. Large (720 px), for the banner's size.
 */
const loadAlbums = async (tracks: Track[], max: number, leadArtist?: string) => {
  const byLead = (track: Track) =>
    track.artists.some((artist) => artist.id && artist.id == leadArtist) ? 0 : 1;
  const sorted = [...tracks].sort((a, b) => byLead(a) - byLead(b));
  const albums: Image[] = [];
  const seenAlbums = new Set<string>();
  const seenArtists = new Set<string>();
  for (const pass of [0, 1])
    for (const track of sorted) {
      if (albums.length >= max) break;
      const url = largestUrl(track);
      if (!SIZED.test(url)) continue;
      const album = track.album?.id || url.replace(/=[^=/]*$/, "");
      const artist = track.artists[0]?.id || track.artists[0]?.name;
      if (seenAlbums.has(album) || (pass == 0 && seenArtists.has(artist))) continue;
      try {
        albums.push(await loadImage(url.replace(/=w\d+-h\d+.*$/, "=w720-h720-l90-rj")));
        seenAlbums.add(album);
        seenArtists.add(artist);
      } catch {
        // unavailable: the next one
      }
    }
  return albums;
};

/**
 * The covers' gradient, toned down the same way, drawn at 600 px (it is smooth) and
 * scaled up; grain is added later, at the banner's own size.
 */
export const paintBannerBackground = (colors: RGB[], key: string) => {
  const small = 600;
  const pixels = renderMeshFrame(colors, {
    size: small,
    t: 1253106 + (hash(key) % 100000) * 37,
  });
  for (let i = 0; i < pixels.length; i += 4) {
    const grey = pixels[i] * 0.3 + pixels[i + 1] * 0.59 + pixels[i + 2] * 0.11;
    for (let j = 0; j < 3; j++) {
      const desaturated = pixels[i + j] + (grey - pixels[i + j]) * 0.3;
      // pulled towards the app background less than on the covers: the page fades
      // the banner out already
      pixels[i + j] = desaturated + (BACKGROUND[j] - desaturated) * 0.28;
    }
  }
  const frame = createCanvas(small, small);
  frame.getContext("2d").putImageData(new ImageData(pixels, small, small), 0, 0);

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");
  ctx.quality = "best";
  ctx.drawImage(frame, 0, 0, SIZE, SIZE);
  return canvas;
};

export const addBannerGrain = (ctx: CanvasRenderingContext2D, seed: number) => {
  const image = ctx.getImageData(0, 0, SIZE, SIZE);
  const pixels = image.data;
  const next = random(seed);
  for (let i = 0; i < pixels.length; i += 4) {
    const noise =
      Math.sqrt(-2 * Math.log(next() + 1e-12)) * Math.cos(2 * Math.PI * next());
    const lum = (pixels[i] * 0.3 + pixels[i + 1] * 0.59 + pixels[i + 2] * 0.11) / 255;
    const amount = noise * GRAIN * (0.6 + 0.8 * Math.min(lum * 2, 1));
    pixels[i] += amount;
    pixels[i + 1] += amount;
    pixels[i + 2] += amount;
  }
  ctx.putImageData(image, 0, 0);
};

/** An album as a card: rounded, with a shadow, centred on (x, y), turned by `angle`°. */
const drawCard = (
  ctx: CanvasRenderingContext2D,
  album: Image,
  x: number,
  y: number,
  size: number,
  angle: number,
  shadow = 0.5
) => {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.shadowColor = `rgba(0,0,0,${shadow})`;
  ctx.shadowBlur = size * 0.14;
  ctx.shadowOffsetY = size * 0.05;
  ctx.beginPath();
  ctx.roundRect(-size / 2, -size / 2, size, size, size * 0.035);
  ctx.fillStyle = "#111";
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.clip();
  const side = Math.min(album.width, album.height);
  ctx.drawImage(
    album,
    (album.width - side) / 2,
    (album.height - side) / 2,
    side,
    side,
    -size / 2,
    -size / 2,
    size,
    size
  );
  // lifted a little: the page shows the banner fading out, which dims them
  ctx.globalCompositeOperation = "screen";
  ctx.fillStyle = "rgba(255,255,255,.07)";
  ctx.fillRect(-size / 2, -size / 2, size, size);
  ctx.restore();
};

/**
 * A hand of cards along a gentle arc across the width: the lead in the middle and in
 * front, the others smaller and turned further the further out they are, alternating
 * sides; the outer ones run off the edges.
 */
const fan = (ctx: CanvasRenderingContext2D, albums: Image[]) => {
  const count = Math.min(albums.length, 7);
  const cx = SIZE / 2;
  const cy = SIZE * MIDDLE;
  const radius = SIZE * 1.5;
  const step = 9.5;
  // slots -n…n, the album for each: 0 the lead, then right, left, right, …
  const slots: number[] = [];
  for (let i = 1; i < count; i++) slots.push(i % 2 ? (i + 1) / 2 : -i / 2);
  const albumAt = (slot: number) => (slot > 0 ? 2 * slot - 1 : -2 * slot);

  const draw = (slot: number) => {
    const a = (slot * step * Math.PI) / 180;
    drawCard(
      ctx,
      albums[albumAt(slot)],
      cx + Math.sin(a) * radius * 0.98,
      cy + radius - Math.cos(a) * radius + Math.abs(slot) * SIZE * 0.01,
      SIZE * 0.33 * 0.86 ** Math.abs(slot),
      slot * step * 0.9
    );
  };
  // outermost first, so the ones nearer the middle lie on top
  [...slots].sort((a, b) => Math.abs(b) - Math.abs(a)).forEach(draw);
  draw(0);
};

/**
 * The lead in the middle, the rest tossed around it, smaller further out; clear of the
 * header's buttons in the top corners.
 */
const scatter = (ctx: CanvasRenderingContext2D, albums: Image[], seed: number) => {
  const next = random(seed);
  const cx = SIZE / 2;
  const cy = SIZE * MIDDLE;
  // around the lead: [x, y, size], as shares of the banner, from its middle
  const spots = [
    [-0.3, -0.12, 0.25],
    [0.31, -0.1, 0.26],
    [-0.36, 0.17, 0.24],
    [0.35, 0.18, 0.25],
    [-0.04, -0.29, 0.2],
    [0.07, 0.34, 0.22],
    [-0.52, 0.42, 0.21],
    [0.52, 0.43, 0.21],
  ];
  const shown = spots
    .slice(0, albums.length - 1)
    .map((spot, i) => ({ spot, album: albums[i + 1] }))
    // furthest first: behind
    .sort((a, b) => Math.hypot(b.spot[0], b.spot[1]) - Math.hypot(a.spot[0], a.spot[1]));
  for (const { spot, album } of shown) {
    const jitter = () => (next() - 0.5) * 0.03 * SIZE;
    drawCard(
      ctx,
      album,
      cx + spot[0] * SIZE + jitter(),
      cy + spot[1] * SIZE + jitter(),
      spot[2] * SIZE,
      (next() - 0.5) * 18
    );
  }
  drawCard(ctx, albums[0], cx, cy, SIZE * 0.36, (next() - 0.5) * 6, 0.6);
};

/**
 * A wall of the mix's albums, turned and running off every edge, dimmed (most under
 * the header and at the edges); the lead lifted off it in the middle.
 */
const wall = (ctx: CanvasRenderingContext2D, albums: Image[], seed: number) => {
  const next = random(seed);
  const tile = SIZE * 0.24;
  const gap = SIZE * 0.022;
  const pool = albums.length > 1 ? albums.slice(1) : albums;
  let i = Math.floor(next() * pool.length);
  ctx.save();
  ctx.translate(SIZE / 2, SIZE * MIDDLE);
  ctx.rotate((-14 * Math.PI) / 180);
  for (let row = -4; row <= 4; row++)
    for (let col = -4; col <= 4; col++)
      drawCard(
        ctx,
        pool[i++ % pool.length],
        col * (tile + gap) + (row % 2 ? (tile + gap) / 2 : 0),
        row * (tile + gap),
        tile,
        0,
        0.35
      );
  ctx.restore();

  const dim = ctx.createRadialGradient(
    SIZE / 2, SIZE * MIDDLE, SIZE * 0.15,
    SIZE / 2, SIZE * MIDDLE, SIZE * 0.8
  );
  dim.addColorStop(0, "rgba(10,12,12,.35)");
  dim.addColorStop(1, "rgba(10,12,12,.8)");
  ctx.fillStyle = dim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  // darker still under the header, so its buttons read
  const top = ctx.createLinearGradient(0, 0, 0, SIZE * 0.25);
  top.addColorStop(0, "rgba(10,12,12,.55)");
  top.addColorStop(1, "rgba(10,12,12,0)");
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, SIZE, SIZE * 0.25);

  drawCard(ctx, albums[0], SIZE / 2, SIZE * MIDDLE, SIZE * 0.38, 0, 0.75);
};

/**
 * Renders a mix's banner as a JPEG. `key` (the mix's playlist id) fixes the gradient's
 * shape and the grain, like the cover's; `leadArtist` (an artist id) gets the lead
 * album. Returns null when none of the mix's album art could be loaded.
 */
export const renderMixBanner = async (
  tracks: Track[],
  key: string,
  leadArtist?: string,
  style: MixBannerStyle = MIX_BANNER_STYLE
): Promise<Buffer | null> => {
  const albums = await loadAlbums(tracks, style == "wall" ? 12 : 9, leadArtist);
  if (!albums.length) return null;

  const colors = await gradientColors(albums.slice(0, 4));
  const canvas = paintBannerBackground(colors, key);
  const ctx = canvas.getContext("2d");

  // a little darker under the header's buttons
  const shade = ctx.createLinearGradient(0, 0, 0, SIZE * 0.3);
  shade.addColorStop(0, "rgba(0,0,0,.2)");
  shade.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, SIZE, SIZE * 0.3);

  const seed = hash(key);
  if (style == "fan") fan(ctx, albums);
  else if (style == "scatter") scatter(ctx, albums, seed);
  else wall(ctx, albums, seed);

  addBannerGrain(ctx, seed);
  return canvas.toBuffer("image/jpeg", { quality: 0.88 });
};

/** the mix's lead artist, from its name ("<artist> Mix"); none for genre mixes */
export const mixLeadArtist = (title: string, tracks: Track[]) => {
  const name = title.replace(/ Mix$/, "");
  for (const track of tracks)
    for (const artist of track.artists || [])
      if (artist.id && artist.name == name) return artist.id;
  return undefined;
};
