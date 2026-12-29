import { RGB } from "./pixels";

/** The colours of a radio scene. */
export type ScenePalette = {
  skyTop: RGB;
  skyBottom: RGB;
  /** faint clouds high in the sky */
  haze: RGB;
  /** the streaks along the horizon, from far (top) to near (bottom) */
  streaks: RGB[];
  ground: RGB;
  groundDark: RGB;
  groundLight: RGB;
  tower: RGB;
  /** a few stars, for night skies */
  stars?: RGB;
};

const hex = (value: string) =>
  [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as RGB;

/** The reference picture's own colours: a pale sky, peach and orange horizon, a navy tower. */
export const REFERENCE_PALETTE: ScenePalette = {
  skyTop: hex("#f8f6f1"),
  skyBottom: hex("#f1ede6"),
  haze: hex("#e2ecf2"),
  streaks: ["#d6e7f2", "#bcd8ec", "#fbfaf7", "#f7d9c3", "#f2bb95", "#ea9a63", "#dc7f48"].map(
    hex
  ),
  ground: hex("#c9653b"),
  groundDark: hex("#b2532f"),
  groundLight: hex("#dd8a5c"),
  tower: hex("#2f4a87"),
};

/** A hue moved `t` of the way towards another, the short way round. */
const towardHue = (from: number, to: number, t: number) => {
  let d = to - from;
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return from + d * t;
};

/** HSL (0-1) to RGB. */
export const hsl = (h: number, s: number, l: number): RGB => {
  h = ((h % 1) + 1) % 1;
  const k = (n: number) => (n + h * 12) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) =>
    l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255)) as RGB;
};

export type AlbumColor = {
  hue: number;
  saturation: number;
  lightness: number;
  area: number;
};

/** The album's leading hue (a strong colour that covers enough of it) and a second one. */
export const albumHues = (colors: AlbumColor[]) => {
  const strong = [...colors]
    .filter((c) => c.saturation > 0.15 && c.lightness > 0.12 && c.lightness < 0.9)
    .sort((a, b) => b.saturation * Math.sqrt(b.area) - a.saturation * Math.sqrt(a.area));
  const main = strong[0]?.hue ?? 0.07;
  const second =
    strong.find((c) => Math.min(Math.abs(c.hue - main), 1 - Math.abs(c.hue - main)) > 0.08)
      ?.hue ?? main + 0.55;
  // how colourful the album is: grey albums get quieter scenes
  const vivid = Math.min(1, (strong[0]?.saturation ?? 0.2) * 1.4);
  return { main, second, vivid };
};

/**
 * Day: the reference's look in the album's colours. The horizon and the ground take
 * the album's main hue; the sky and far streaks its second; the tower is dark, in
 * the colour opposite the ground (navy against orange in the reference).
 */
export const dayPalette = (colors: AlbumColor[]): ScenePalette => {
  const { main, second, vivid } = albumHues(colors);
  const s = 0.35 + 0.45 * vivid;
  return {
    skyTop: hsl(second, 0.25 * s, 0.965),
    skyBottom: hsl(main, 0.3 * s, 0.93),
    haze: hsl(second, 0.45 * s, 0.9),
    streaks: [
      hsl(second, 0.5 * s, 0.88),
      hsl(second, 0.55 * s, 0.8),
      hsl(main, 0.2, 0.98),
      hsl(main, 0.7 * s, 0.86),
      hsl(main, 0.75 * s, 0.76),
      hsl(main, 0.8 * s, 0.64),
      hsl(main, 0.75 * s, 0.55),
    ],
    ground: hsl(main, 0.6 * s, 0.5),
    groundDark: hsl(main, 0.62 * s, 0.42),
    groundLight: hsl(main, 0.65 * s, 0.62),
    // navy, as in the reference, leaning a little towards the album
    tower: hsl(towardHue(0.62, main, 0.12), 0.45, 0.3),
  };
};

/**
 * Dusk: the same scene after sunset: a deep sky in the album's second hue, the
 * horizon glowing in its main hue, a near-black tower and a few stars.
 */
export const duskPalette = (colors: AlbumColor[]): ScenePalette => {
  const { main, second, vivid } = albumHues(colors);
  const s = 0.4 + 0.5 * vivid;
  return {
    skyTop: hsl(second, 0.45 * s, 0.13),
    skyBottom: hsl(second, 0.4 * s, 0.3),
    haze: hsl(second, 0.35 * s, 0.24),
    streaks: [
      hsl(second, 0.4 * s, 0.38),
      hsl(second, 0.35 * s, 0.46),
      hsl(main, 0.6 * s, 0.72),
      hsl(main, 0.8 * s, 0.62),
      hsl(main, 0.85 * s, 0.55),
      hsl(main, 0.8 * s, 0.46),
      hsl(main, 0.7 * s, 0.36),
    ],
    ground: hsl(second, 0.35 * s, 0.14),
    groundDark: hsl(second, 0.35 * s, 0.1),
    groundLight: hsl(main, 0.5 * s, 0.3),
    tower: hsl(second, 0.3, 0.07),
    stars: hsl(main, 0.3, 0.9),
  };
};

/**
 * Night: darker than dusk, to sit with the app's dark theme. A near-black sky in
 * the album's second hue, a low, dim glow along the horizon in its main hue (no
 * brighter than the app's secondary text), a black ground, and stars.
 */
export const nightPalette = (colors: AlbumColor[]): ScenePalette => {
  const { main, second, vivid } = albumHues(colors);
  const s = 0.35 + 0.45 * vivid;
  return {
    skyTop: hsl(second, 0.35 * s, 0.06),
    skyBottom: hsl(second, 0.35 * s, 0.13),
    haze: hsl(second, 0.25 * s, 0.11),
    streaks: [
      hsl(second, 0.3 * s, 0.17),
      hsl(second, 0.3 * s, 0.21),
      hsl(main, 0.45 * s, 0.4),
      hsl(main, 0.6 * s, 0.33),
      hsl(main, 0.65 * s, 0.27),
      hsl(main, 0.6 * s, 0.2),
      hsl(main, 0.5 * s, 0.14),
    ],
    ground: hsl(second, 0.25 * s, 0.07),
    groundDark: hsl(second, 0.25 * s, 0.045),
    groundLight: hsl(main, 0.4 * s, 0.15),
    tower: hsl(second, 0.2, 0.75),
    stars: hsl(main, 0.2, 0.85),
  };
};
