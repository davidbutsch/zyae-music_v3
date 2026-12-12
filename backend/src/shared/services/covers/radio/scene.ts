import { Pixels, RGB, dither, mix } from "./pixels";

import { ScenePalette } from "./palette";

// The parts of a radio scene, each drawn on a small pixel canvas. They are laid out
// with a Layout, so scenes can be put together from them differently.

export type Layout = {
  size: number;
  /** the tower's middle, and where it stands */
  cx: number;
  groundY: number;
  /** where the lattice narrows to the mast, and the mast's tip */
  latticeTop: number;
  mastTop: number;
  baseHalfWidth: number;
  /** the record: around the top of the tower */
  record: { cx: number; cy: number; r: number };
  /** the band of streaks along the horizon */
  horizon: [number, number];
};

/** The scene of the reference picture, on a 150-pixel canvas. */
export const TOWER_LAYOUT: Layout = {
  size: 150,
  cx: 75,
  groundY: 131,
  latticeTop: 30,
  mastTop: 7,
  baseHalfWidth: 13,
  record: { cx: 75, cy: 38, r: 21 },
  horizon: [77, 130],
};

/** The sky: a gradient in a few flat steps, dithered between them. */
export const drawSky = (px: Pixels, palette: ScenePalette, layout: Layout) => {
  const steps = 6;
  for (let y = 0; y < layout.groundY; y++)
    for (let x = 0; x < px.width; x++) {
      const t = (y / layout.groundY) * steps;
      const level = Math.min(steps, Math.floor(t + dither(x, y))) / steps;
      px.set(x, y, mix(palette.skyTop, palette.skyBottom, level));
    }
};

/** Faint clouds high up: flat stacked bars, softened at their ends by dithering. */
export const drawHaze = (
  px: Pixels,
  palette: ScenePalette,
  layout: Layout,
  random: () => number
) => {
  const count = 2 + Math.floor(random() * 2);
  for (let i = 0; i < count; i++) {
    // away from the tower, to the sides
    const side = i % 2 ? 1 : -1;
    const cx = layout.cx + side * (35 + random() * 30);
    const cy = 10 + random() * 40;
    const width = 18 + random() * 22;
    for (let row = 0; row < 4; row++) {
      const half = (width / 2) * (1 - Math.abs(row - 1.5) * 0.28);
      for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) {
        const edge = Math.abs(x - cx) / half;
        if (edge < 0.7 || dither(x, cy + row) > edge - 0.2)
          px.set(x, cy + row, palette.haze, 0.8);
      }
    }
  }
};

/** Stars: single pixels in the upper sky (night palettes only). */
export const drawStars = (
  px: Pixels,
  palette: ScenePalette,
  layout: Layout,
  random: () => number
) => {
  if (!palette.stars) return;
  const { record } = layout;
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(random() * px.width);
    const y = Math.floor(random() * layout.horizon[0] * 0.8);
    if (Math.hypot(x - record.cx, y - record.cy) < record.r + 4) continue;
    px.set(x, y, palette.stars, random() < 0.3 ? 1 : 0.55);
  }
};

/**
 * The horizon, as in the reference: far away, long pale streaks over the sky; nearer
 * the ground, solid bands getting warmer and darker, crossed by lighter and darker
 * lines. A band's top rows are only partly filled, so bands run into each other.
 */
export const drawStreaks = (
  px: Pixels,
  palette: ScenePalette,
  layout: Layout,
  random: () => number
) => {
  const [top, bottom] = layout.horizon;
  const c = palette.streaks;
  type Band = { to: number; base?: RGB; colors: RGB[]; density: number };
  const bands: Band[] = [
    { to: 0.12, colors: [c[0], c[1]], density: 0.3 },
    { to: 0.25, colors: [c[2], c[0], c[3]], density: 0.45 },
    { to: 0.38, colors: [c[1], c[3], c[2]], density: 0.4 },
    { to: 0.53, base: c[3], colors: [c[2], c[4]], density: 0.3 },
    { to: 0.7, base: c[4], colors: [c[3], c[5]], density: 0.35 },
    { to: 0.86, base: c[5], colors: [c[4], c[6]], density: 0.35 },
    { to: 1, base: c[6], colors: [c[5], palette.groundLight], density: 0.35 },
  ];

  /** dashes along a row: long ones, `density` of the row covered */
  const dashes = (y: number, colors: RGB[], density: number) => {
    let x = -Math.floor(random() * 30);
    while (x < px.width) {
      const length = 5 + Math.floor(random() * 34);
      if (random() < density * 1.6)
        px.hline(x, x + length - 1, y, colors[Math.floor(random() * colors.length)]);
      x += length + 2 + Math.floor(random() * 10);
    }
  };

  let from = top;
  for (const band of bands) {
    const to = Math.round(top + band.to * (bottom - top));
    for (let y = from; y < to; y++) {
      if (band.base) {
        // the first rows only partly: a ragged edge
        if (y - from < 2) dashes(y, [band.base], 0.5);
        else px.hline(0, px.width - 1, y, band.base);
      }
      if (band.base ? random() < 0.55 : random() < 0.75) dashes(y, band.colors, band.density);
    }
    from = to;
  }
};

/** The ground: flat, with darker furrows and a few light dashes. */
export const drawGround = (
  px: Pixels,
  palette: ScenePalette,
  layout: Layout,
  random: () => number
) => {
  px.rect(0, layout.groundY, px.width, px.height - layout.groundY, palette.ground);
  for (let y = layout.groundY + 2; y < px.height; y += 2 + Math.floor(random() * 3)) {
    let x = -Math.floor(random() * 10);
    while (x < px.width) {
      const length = 6 + Math.floor(random() * 40);
      const color = random() < 0.75 ? palette.groundDark : palette.groundLight;
      if (random() < 0.6) px.hline(x, x + length, y, color);
      x += length + 2 + Math.floor(random() * 10);
    }
  }
};

/**
 * The record, behind the tower: the album art on a disc, pixelated, with a few
 * grooves, a darker rim and label ring, a glint, and a hole the mast goes through.
 */
export const drawRecord = (px: Pixels, art: Pixels, layout: Layout) => {
  const { cx, cy, r } = layout.record;
  const hole = 3.2;
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const d = Math.hypot(dx, dy);
      if (d > r || d < hole) continue;

      const ax = Math.min(art.width - 1, Math.max(0, Math.floor(((dx + r) / (2 * r)) * art.width)));
      const ay = Math.min(art.height - 1, Math.max(0, Math.floor(((dy + r) / (2 * r)) * art.height)));
      let color = art.get(ax, ay);

      if (d > r - 1.2) color = mix(color, [0, 0, 0], 0.55); // rim
      else if (d > 6.5 && d < 7.5) color = mix(color, [0, 0, 0], 0.35); // label edge
      else if (d > 8 && Math.floor(d) % 4 == 0) color = mix(color, [0, 0, 0], 0.18); // grooves
      // a glint: light catching the grooves up and to the right
      const angle = Math.atan2(dy, dx);
      if (d > 8 && d < r - 1.5 && Math.abs(angle + 0.8) < 0.2)
        color = mix(color, [255, 255, 255], 0.22);

      px.set(x, y, color);
    }
};

/**
 * The tower: a thin lattice mast, one pixel wide everywhere, as in the reference:
 * two legs narrowing to the mast, crossbars, X-bracing in panels that grow taller
 * towards the ground, a small platform, and two cabinets at its foot.
 */
export const drawTower = (px: Pixels, palette: ScenePalette, layout: Layout) => {
  const { cx, groundY, latticeTop, mastTop, baseHalfWidth } = layout;
  const color = palette.tower;
  const topHalf = 1;
  const half = (y: number) =>
    topHalf + ((y - latticeTop) / (groundY - latticeTop)) * (baseHalfWidth - topHalf);

  // panel edges: each panel a little taller than the one above it
  const panels = 9;
  const growth = 1.13;
  const first = ((groundY - latticeTop) * (growth - 1)) / (growth ** panels - 1);
  const levels = [latticeTop];
  for (let i = 0; i < panels; i++) levels.push(levels[i] + first * growth ** i);
  levels[panels] = groundY;

  for (let i = 0; i < panels; i++) {
    const [y1, y2] = [levels[i], levels[i + 1]];
    px.line(cx - half(y1), y1, cx + half(y2), y2, color);
    px.line(cx + half(y1), y1, cx - half(y2), y2, color);
    px.hline(cx - half(y1), cx + half(y1), Math.round(y1), color);
  }
  // legs
  px.line(cx - topHalf, latticeTop, cx - baseHalfWidth, groundY, color);
  px.line(cx + topHalf, latticeTop, cx + baseHalfWidth, groundY, color);

  // the mast, with a platform and two short antennas
  px.line(cx, latticeTop, cx, mastTop, color);
  px.hline(cx - 2, cx + 2, latticeTop + 6, color);
  px.hline(cx - 1, cx + 1, mastTop + 8, color);
  px.hline(cx - 1, cx + 1, mastTop + 14, color);

  // the line it stands on, across the whole picture
  px.hline(0, px.width - 1, groundY, color);

  // cabinets at its foot
  px.rect(cx - 5, groundY - 5, 3, 4, color);
  px.rect(cx + 2, groundY - 4, 3, 3, color);
};
