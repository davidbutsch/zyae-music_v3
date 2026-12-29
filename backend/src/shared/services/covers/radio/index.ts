import { AlbumColor, REFERENCE_PALETTE, albumHues, ScenePalette, dayPalette, duskPalette, nightPalette } from "./palette";
import { Pixels, RGB, seeded } from "./pixels";
import {
  Layout,
  TOWER_LAYOUT,
  drawGround,
  drawHaze,
  drawRecord,
  drawSky,
  drawStars,
  drawStreaks,
  drawTower,
} from "./scene";
import { hash, loadArt } from "../art";
import { BANNER_SIZE } from "../renderMixBanner";

import { Image, createCanvas, loadImage } from "canvas";
import { Track } from "@/types";
import { contrastingColor } from "./contrast";
import { TowerStyle, drawStyledTower, drawWaves } from "./towers";
import { drawSmoothRecord } from "./record";
import { extractColors } from "extract-colors";
import fs from "fs";
import path from "path";

// A radio's cover: a pixel-art landscape with a broadcast tower, and a record made
// of the track's album art around the top of the tower (where the reference has its
// signal rings). The scene is drawn small, pixel by pixel, and enlarged with square
// pixels; the record is drawn at full size between its background and its tower.

const SIZE = 600;
/** the see-through logo of the mix covers (assets/logo/make-cover-logo.py) */
const logoFile = path.join(process.cwd(), "assets/logo/cover-logo.png");

export type RadioMood = "day" | "dusk" | "night" | "reference";
/**
 * Where the record sits: high (the horizon and ground take the lower third), in
 * the middle of the cover (the horizon and ground pushed down), or halfway between.
 */
export type RecordPlacement = "high" | "halfway" | "centered";
const PLACEMENTS: Record<RecordPlacement, { cy: number; groundY: number; horizon: [number, number] }> = {
  high: { cy: 47, groundY: 131, horizon: [77, 130] },
  halfway: { cy: 61, groundY: 136, horizon: [90, 135] },
  centered: { cy: 75, groundY: 140, horizon: [100, 139] },
};

export type RecordSize = "small" | "medium" | "mediumLarge" | "larger" | "large";

/** the record's radius and centre height on the scene's 150-pixel canvas */
const RECORDS: Record<RecordSize, { r: number; cy: number }> = {
  small: { r: 21, cy: 38 },
  medium: { r: 30, cy: 44 },
  mediumLarge: { r: 34, cy: 47 },
  larger: { r: 38, cy: 51 },
  large: { r: 40, cy: 50 },
};

/** The album art as a small square of pixels (for a pixelated record), and its colours. */
const albumPixels = (image: Image, size: number) => {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext("2d");
  const side = Math.min(image.width, image.height);
  ctx.drawImage(
    image,
    (image.width - side) / 2,
    (image.height - side) / 2,
    side,
    side,
    0,
    0,
    size,
    size
  );
  const { data } = ctx.getImageData(0, 0, size, size);
  const art = new Pixels(size, size);
  for (let i = 0; i < size * size; i++)
    art.set(i % size, Math.floor(i / size), [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
  return { art, data };
};

const palettes: Record<RadioMood, (colors: AlbumColor[]) => ScenePalette> = {
  day: dayPalette,
  dusk: duskPalette,
  night: nightPalette,
  reference: () => REFERENCE_PALETTE,
};

/**
 * Renders a radio's cover as a PNG from its track's album art. `key` (the radio's
 * playlist id) fixes the clouds and streaks. Returns null when the art could not
 * be loaded.
 */
/** in the banners' file names: changed when they are drawn differently */
export const RADIO_BANNER_VERSION = "radio1";

export const renderRadioCover = async (
  seed: Track,
  key: string,
  {
    mood = "dusk",
    recordSize = "larger",
    pixelRecord = false,
    contrastTower = true,
    towerStyle = "beacon",
    placement = "halfway",
    banner = false,
  }: {
    /** the page's banner: twice the size, without the logo (a JPEG) */
    banner?: boolean;
    placement?: RecordPlacement;
    /** classic: the reference's, its steeple past the record; the others end at its centre */
    towerStyle?: TowerStyle;
    mood?: RadioMood;
    recordSize?: RecordSize;
    pixelRecord?: boolean;
    /** a tower in the colour that stands out most from what is behind it */
    contrastTower?: boolean;
  } = {}
): Promise<Buffer | null> => {
  const size = banner ? BANNER_SIZE : SIZE;
  const image = await loadArt(seed, banner ? 1200 : 544);
  if (!image) return null;

  const record = RECORDS[recordSize];
  const place = PLACEMENTS[placement];
  const towerHeight = place.groundY - place.cy;
  const layout: Layout = {
    ...TOWER_LAYOUT,
    groundY: place.groundY,
    horizon: place.horizon,
    // a shorter tower stands on narrower legs
    baseHalfWidth: Math.round(
      (TOWER_LAYOUT.baseHalfWidth * towerHeight) / (TOWER_LAYOUT.groundY - 47)
    ),
    record: {
      ...TOWER_LAYOUT.record,
      r: record.r,
      cy: placement == "high" ? record.cy : place.cy,
    },
  };
  const scale = size / layout.size;

  const small = albumPixels(image, 64);
  const colors: AlbumColor[] = await extractColors(
    { data: [...small.data], width: 64, height: 64 },
    { distance: 0.12 }
  );
  let palette = palettes[mood](colors);
  const random = seeded(hash(key));

  // the background
  const scene = new Pixels(layout.size, layout.size);
  drawSky(scene, palette, layout);
  drawStars(scene, palette, layout, random);
  drawHaze(scene, palette, layout, random);
  drawStreaks(scene, palette, layout, random);
  if (pixelRecord) drawRecord(scene, albumPixels(image, record.r * 2).art, layout);
  drawGround(scene, palette, layout, random);

  // the tower, a layer of its own, in front of the record
  let tower = new Pixels(layout.size, layout.size);
  towerStyle == "classic"
    ? drawTower(tower, palette, layout)
    : drawStyledTower(tower, palette, layout, towerStyle);

  if (contrastTower) {
    // what is behind each of its pixels: the record (as the art at the scene's
    // pixel size) or the background
    const art = albumPixels(image, record.r * 2).art;
    const { cx, cy, r } = layout.record;
    const onRecord: RGB[] = [];
    const onScene: RGB[] = [];
    for (let y = 0; y < layout.size; y++)
      for (let x = 0; x < layout.size; x++) {
        if (!tower.drawn[y * layout.size + x]) continue;
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        if (Math.hypot(dx, dy) <= r)
          onRecord.push(
            art.get(
              Math.min(art.width - 1, Math.floor(dx + r)),
              Math.min(art.height - 1, Math.floor(dy + r))
            )
          );
        else onScene.push(scene.get(x, y));
      }
    const { main, second } = albumHues(colors);
    palette = { ...palette, tower: contrastingColor(onRecord, onScene, [main, second]) };
    tower = new Pixels(layout.size, layout.size);
    towerStyle == "classic"
    ? drawTower(tower, palette, layout)
    : drawStyledTower(tower, palette, layout, towerStyle);
  }

  // radio waves around the record, behind the tower, in its colour
  const waves = new Pixels(layout.size * 2, layout.size * 2);
  drawWaves(waves, palette.tower, layout, random);

  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(scene.toCanvas(scale), 0, 0);
  if (!pixelRecord)
    drawSmoothRecord(
      ctx,
      image,
      layout.record.cx * scale,
      layout.record.cy * scale,
      record.r * scale,
      scale
    );
  ctx.drawImage(waves.toCanvas(scale / 2), 0, 0);
  ctx.drawImage(tower.toCanvas(scale), 0, 0);

  // the logo, small and see-through, in the bottom right corner, as on the mixes
  // (at full resolution: it is not part of the scene)
  if (banner) return canvas.toBuffer("image/jpeg", { quality: 0.9 });

  if (fs.existsSync(logoFile)) {
    const logo = await loadImage(logoFile);
    const logoHeight = 44;
    const logoWidth = (logo.width / logo.height) * logoHeight;
    ctx.shadowColor = "rgba(0,0,0,.3)";
    ctx.shadowBlur = 8;
    ctx.drawImage(logo, SIZE - 28 - logoWidth, SIZE - 28 - logoHeight, logoWidth, logoHeight);
  }

  return canvas.toBuffer("image/png");
};
