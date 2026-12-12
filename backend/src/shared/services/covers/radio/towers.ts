import { Pixels, RGB, mix } from "./pixels";

import { Layout } from "./scene";
import { ScenePalette } from "./palette";

// Towers that end at the record's centre: the eye follows them up to the hole,
// where a beacon sits. All one pixel wide, like the reference's.

export type TowerStyle = "classic" | "beacon" | "guyed" | "eiffel";

type Lattice = {
  cx: number;
  top: number;
  bottom: number;
  topHalf: number;
  baseHalf: number;
  panels: number;
  /** 1: straight legs; more: legs that sweep in towards the top (an Eiffel curve) */
  curve?: number;
};

/** Two legs with crossbars and X-bracing, panels taller towards the ground. */
const drawLattice = (px: Pixels, color: RGB, l: Lattice) => {
  const curve = l.curve ?? 1;
  const half = (y: number) =>
    l.topHalf + (l.baseHalf - l.topHalf) * ((y - l.top) / (l.bottom - l.top)) ** curve;

  const growth = 1.13;
  const first = ((l.bottom - l.top) * (growth - 1)) / (growth ** l.panels - 1);
  const levels = [l.top];
  for (let i = 0; i < l.panels; i++) levels.push(levels[i] + first * growth ** i);
  levels[l.panels] = l.bottom;

  for (let i = 0; i < l.panels; i++) {
    const [y1, y2] = [levels[i], levels[i + 1]];
    px.line(l.cx - half(y1), y1, l.cx + half(y2), y2, color);
    px.line(l.cx + half(y1), y1, l.cx - half(y2), y2, color);
    px.hline(l.cx - half(y1), l.cx + half(y1), Math.round(y1), color);
  }
  // the legs, in short steps so curved ones follow their curve
  for (const side of [-1, 1])
    for (let y = l.top; y < l.bottom; y++)
      px.line(l.cx + side * half(y), y, l.cx + side * half(y + 1), y + 1, color);
};

/** The beacon in the record's hole: a small cross of the tower's colour around a light. */
const drawBeacon = (px: Pixels, color: RGB, cx: number, cy: number) => {
  const light = mix(color, [255, 255, 255], 0.8);
  px.set(cx - 1, cy, color);
  px.set(cx + 1, cy, color);
  px.set(cx, cy - 1, color);
  px.set(cx, cy + 1, color);
  px.set(cx, cy, light);
};

const ground = (px: Pixels, color: RGB, layout: Layout) => {
  px.hline(0, px.width - 1, layout.groundY, color);
  px.rect(layout.cx - 5, layout.groundY - 5, 3, 4, color);
  px.rect(layout.cx + 2, layout.groundY - 4, 3, 3, color);
};

/** The lattice of the reference, its top ending at the beacon. */
const beacon = (px: Pixels, color: RGB, layout: Layout) => {
  const { cx, cy } = layout.record;
  drawLattice(px, color, {
    cx,
    top: cy + 2,
    bottom: layout.groundY,
    topHalf: 1,
    baseHalf: layout.baseHalfWidth,
    panels: 9,
  });
  px.hline(cx - 2, cx + 2, cy + 3, color); // a platform under the beacon
  drawBeacon(px, color, cx, cy);
};

/**
 * A slender guyed mast: a narrow lattice straight up to the beacon, held by guy
 * wires that all run from the centre and the mast's middle down to the ground, so
 * they point at the hole.
 */
const guyed = (px: Pixels, color: RGB, layout: Layout) => {
  const { cx, cy } = layout.record;
  const bottom = layout.groundY;
  drawLattice(px, color, {
    cx,
    top: cy + 2,
    bottom,
    topHalf: 1,
    baseHalf: 2,
    panels: 14,
  });
  const middle = cy + (bottom - cy) * 0.45;
  for (const side of [-1, 1]) {
    for (const [fromY, out] of [
      [cy + 2, 52],
      [middle, 30],
    ] as const) {
      px.line(cx + side * 1, fromY, cx + side * out, bottom - 1, color);
      px.rect(cx + side * out - 1, bottom - 1, 3, 1, color); // the anchor
    }
  }
  px.hline(0, px.width - 1, bottom, color);
  drawBeacon(px, color, cx, cy);
};

/** Curved legs, Eiffel-like, sweeping in to the beacon. */
const eiffel = (px: Pixels, color: RGB, layout: Layout) => {
  const { cx, cy } = layout.record;
  drawLattice(px, color, {
    cx,
    top: cy + 2,
    bottom: layout.groundY,
    topHalf: 1,
    baseHalf: layout.baseHalfWidth + 6,
    panels: 9,
    curve: 2,
  });
  px.hline(cx - 2, cx + 2, cy + 3, color);
  drawBeacon(px, color, cx, cy);
};

export const towers: Record<
  Exclude<TowerStyle, "classic">,
  (px: Pixels, color: RGB, layout: Layout) => void
> = {
  beacon: (px, color, layout) => {
    beacon(px, color, layout);
    ground(px, color, layout);
  },
  guyed: (px, color, layout) => {
    guyed(px, color, layout);
    px.rect(layout.cx - 5, layout.groundY - 5, 3, 4, color);
  },
  eiffel: (px, color, layout) => {
    eiffel(px, color, layout);
    ground(px, color, layout);
  },
};

export const drawStyledTower = (
  px: Pixels,
  palette: ScenePalette,
  layout: Layout,
  style: Exclude<TowerStyle, "classic">
) => towers[style](px, palette.tower, layout);

/**
 * Radio waves around the record, like a bow tie: a few thin arcs to its left and
 * right, each covering the same angle, so the outer ones are longer. Drawn on a
 * finer pixel grid than the scene (`fine` times), and lightly shaded, in a few
 * flat steps like the rest of the art: each stroke fades a little towards its ends
 * and along its edges, and the outer rings are a little fainter. Seeded, so a radio keeps its waves.
 */
export const drawWaves = (
  px: Pixels,
  color: RGB,
  layout: Layout,
  random: () => number,
  fine = 2
) => {
  const cx = layout.record.cx * fine;
  const cy = layout.record.cy * fine;
  const deg = Math.PI / 180;
  /** a few flat steps of shade, as pixel art shades: full, then two lighter steps */
  const step = (value: number) => (value > 0.7 ? 1 : value > 0.4 ? 0.75 : 0.5);

  // [distance out from the record, widest width] in scene pixels; strength
  const rings: [number, number, number][] = [
    [5, 1.5, 1],
    [11, 1.5, 0.9],
    [17.5, 1.4, 0.75],
  ];

  for (const [offset, widest, strength] of rings) {
    const radius = (layout.record.r + offset) * fine;
    const span = (30 + random() * 6) * deg;
    for (const centre of [0, Math.PI]) {
      const a = centre - span + (random() - 0.5) * 6 * deg;
      const b = centre + span + (random() - 0.5) * 6 * deg;
      const extent = radius + widest * fine;
      for (let y = Math.floor(cy - extent); y <= cy + extent; y++)
        for (let x = Math.floor(cx - extent); x <= cx + extent; x++) {
          const dx = x + 0.5 - cx;
          const dy = y + 0.5 - cy;
          let angle = Math.atan2(dy, dx);
          if (angle < a) angle += 2 * Math.PI;
          if (angle > b) continue;

          // thickest in the middle, thin at the ends
          const along = Math.sin(Math.PI * ((angle - a) / (b - a)));
          const half = ((0.5 + (widest - 0.5) * along) * fine) / 2;
          const across = Math.abs(Math.hypot(dx, dy) - radius);
          if (across > half + 0.5) continue;

          // shading: fading towards the ends, softer at the edges
          const edge = across > half - 0.5 ? 0.8 : 1;
          const alpha = step(Math.min(1, along * 1.6)) * edge * strength;
          if (alpha > 0) px.shade(x, y, color, alpha);
        }
    }
  }
};
