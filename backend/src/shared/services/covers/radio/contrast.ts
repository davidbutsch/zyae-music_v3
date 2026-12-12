import { RGB } from "./pixels";
import { hsl } from "./palette";

/** sRGB to CIELAB (D65): distances in it follow how different colours look. */
const toLab = ([r, g, b]: RGB): [number, number, number] => {
  const lin = (v: number) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const [lr, lg, lb] = [lin(r), lin(g), lin(b)];
  const x = (lr * 0.4124 + lg * 0.3576 + lb * 0.1805) / 0.95047;
  const y = lr * 0.2126 + lg * 0.7152 + lb * 0.0722;
  const z = (lr * 0.0193 + lg * 0.1192 + lb * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
};

/** how many of the pixels behind the tower may be close to its colour */
const PERCENTILE = 0.15;
/** how different from the sky and horizon the tower must be, at least (ΔE) */
const SCENE_MINIMUM = 22;
/** the reference's navy is kept when it does this well against the record as the best */
const NAVY_SHARE = 0.8;
export const NAVY_HUE = 0.62;

const sample = (colors: RGB[]) => {
  const step = Math.max(1, Math.floor(colors.length / 400));
  return colors.filter((_, i) => i % step == 0).map(toLab);
};

/** How different a colour is from nearly all of the pixels (ΔE at the 15th percentile). */
const difference = (color: RGB, labs: [number, number, number][]) => {
  if (!labs.length) return Infinity;
  const [L, A, B] = toLab(color);
  const distances = labs
    .map(([l, a, b]) => Math.hypot(L - l, A - a, B - b))
    .sort((a, b) => a - b);
  return distances[Math.floor(distances.length * PERCENTILE)];
};

/**
 * The tower's colour: one that stands out from the record where the tower crosses
 * it, while staying readable against the sky and horizon. Kept in the scene's
 * style: muted colours, of the reference's navy, the album's own hues or their
 * opposites. Navy stays unless another does clearly better.
 */
export const contrastingColor = (
  record: RGB[],
  scene: RGB[],
  albumHues: number[]
): RGB => {
  const recordLabs = sample(record);
  const sceneLabs = sample(scene);
  const hues = [NAVY_HUE, ...albumHues, ...albumHues.map((hue) => hue + 0.5)];

  type Choice = { color: RGB; score: number };
  let best: Choice | null = null;
  let navy: Choice | null = null;
  hues.forEach((hue, i) => {
    // other hues stay muted, as in the reference's palette; navy may be stronger
    for (const saturation of i == 0 ? [0.3, 0.45, 0.6] : [0.25, 0.35, 0.45])
      for (let lightness = 0.14; lightness <= 0.8; lightness += 0.06) {
        const color = hsl(hue, saturation, lightness);
        if (difference(color, sceneLabs) < SCENE_MINIMUM) continue;
        const score = difference(color, recordLabs);
        if (!best || score > best.score) best = { color, score };
        if (i == 0 && (!navy || score > navy.score)) navy = { color, score };
      }
  });

  const chosen = best as Choice | null;
  const reference = navy as Choice | null;
  if (reference && (!chosen || reference.score >= chosen.score * NAVY_SHARE))
    return reference.color;
  return chosen?.color || hsl(NAVY_HUE, 0.45, 0.3);
};
