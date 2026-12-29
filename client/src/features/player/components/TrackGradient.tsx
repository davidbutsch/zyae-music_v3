import { Box, SxProps } from "@mui/material";
import { useEffect, useId, useRef } from "react";

import { Gradient } from "whatamesh";

type RGB = [number, number, number];

// whatamesh keeps its colours in WebGL uniforms (0-1 RGB) that it uploads on every
// frame: the base colour plus one per wave layer. It has no API for changing them,
// so they are reached through the instance and blended in place.
type GradientInternals = {
  uniforms?: {
    u_baseColor: { value: RGB };
    u_waveLayers: { value: { value: { color: { value: RGB } } }[] };
  };
  conf?: { playing: boolean };
  pause: () => void;
  play: () => void;
  disconnect: () => void;
  initGradient: (selector: string) => void;
};

const TRANSITION_MS = 1500;

// what is shown before the first track's colours arrive, and blended from
const START_COLORS = ["#000000", "#000000", "#000000", "#000000"];

const hexToRgb = (hex: string): RGB => {
  const n = parseInt(hex.replace("#", ""), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** Mixes `hex` towards `target` by `amount` (0 = hex, 1 = target), as a hex colour. */
export const mixHex = (hex: string, target: string, amount: number) =>
  "#" +
  hexToRgb(hex)
    .map((c, i) => {
      const mixed = c + (hexToRgb(target)[i] - c) * amount;
      return Math.round(mixed * 255)
        .toString(16)
        .padStart(2, "0");
    })
    .join("");

const getColorUniforms = (gradient: GradientInternals) =>
  gradient.uniforms
    ? [
        gradient.uniforms.u_baseColor,
        ...gradient.uniforms.u_waveLayers.value.map(
          (layer) => layer.value.color,
        ),
      ]
    : null;

// --- film grain over the gradient ---

// The same grain as the mix covers ("medium"): grey noise with a normal distribution.
// One tile, made once and repeated over the gradient; it stays still while the
// gradient moves under it. Light pixels lighten and dark ones darken what is below,
// so it reads the same over light and dark colours.
const GRAIN_TILE = 256; // device pixels
// standard deviation, in 0-255 levels; the covers use 7, and this layer is shown at
// the gradient's opacity (55% in the player), so it is set higher to come out the same
const GRAIN_STRENGTH = 6;
let grainTile: string | null = null;

const getGrainTile = () => {
  if (grainTile) return grainTile;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = GRAIN_TILE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const image = ctx.createImageData(GRAIN_TILE, GRAIN_TILE);
  for (let i = 0; i < image.data.length; i += 4) {
    // normal distribution (Box–Muller)
    const g =
      Math.sqrt(-2 * Math.log(Math.random() + 1e-12)) *
      Math.cos(2 * Math.PI * Math.random());
    const level = (g * GRAIN_STRENGTH) / 255;
    // white over the colour below lightens it by about `level`, black darkens it
    const value = level > 0 ? 255 : 0;
    image.data[i] = image.data[i + 1] = image.data[i + 2] = value;
    image.data[i + 3] = Math.min(255, Math.abs(level) * 2 * 255);
  }
  ctx.putImageData(image, 0, 0);
  grainTile = canvas.toDataURL();
  return grainTile;
};

const easeInOut = (t: number) =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

/**
 * Animated mesh gradient (Stripe style, via whatamesh) in the given four colours,
 * with film grain on top: the first colour is the base, the other three are the
 * moving waves. It starts black and
 * a change of colours is blended over 1.5s instead of restarting the gradient;
 * without `colors` it keeps the ones it shows. Nothing is drawn while `playing` is false.
 */
export const TrackGradient = ({
  colors,
  playing,
  sx,
}: {
  colors?: [string, string, string, string];
  playing: boolean;
  sx?: SxProps;
}) => {
  const id = `track-gradient-${useId().replace(/:/g, "")}`;
  const gradientRef = useRef<GradientInternals | null>(null);
  // the colours on screen, and the ones being blended towards
  const shown = useRef<RGB[]>(START_COLORS.map(hexToRgb));
  const frame = useRef<number>();

  useEffect(() => {
    const gradient = new Gradient() as unknown as GradientInternals;
    gradient.initGradient(`#${id}`);
    gradientRef.current = gradient;

    return () => {
      cancelAnimationFrame(frame.current!);
      gradient.pause();
      gradient.disconnect();
      gradientRef.current = null;
    };
  }, []);

  // blend to new colours
  const colorKey = colors?.join();
  useEffect(() => {
    if (!colors) return;

    const from = shown.current.map((c) => [...c] as RGB);
    const to = colors.map(hexToRgb);
    let start: number | undefined;

    cancelAnimationFrame(frame.current!);

    const step = (now: number) => {
      const gradient = gradientRef.current;
      const uniforms = gradient && getColorUniforms(gradient);

      // the gradient sets itself up a few frames after mounting
      if (!uniforms) {
        frame.current = requestAnimationFrame(step);
        return;
      }

      start ??= now;
      const t = easeInOut(Math.min((now - start) / TRANSITION_MS, 1));

      uniforms.forEach((uniform, i) => {
        if (!to[i]) return;
        const rgb = from[i].map((c, j) => c + (to[i][j] - c) * t) as RGB;
        uniform.value = rgb;
        shown.current[i] = rgb;
      });

      if (t < 1) frame.current = requestAnimationFrame(step);
    };

    frame.current = requestAnimationFrame(step);
  }, [colorKey]);

  // only animate while visible: a hidden WebGL loop still costs battery and frames
  useEffect(() => {
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    let started = false;
    const sync = () => {
      const gradient = gradientRef.current;
      if (!gradient?.conf || !gradient.uniforms) {
        // not initialised yet (play() before that would draw a mesh that is not built)
        if (!started) frame2 = requestAnimationFrame(sync);
        return;
      }
      started = true;

      const shouldPlay = playing && !reducedMotion;
      // play() starts another animation loop each time, so only call it when stopped
      if (shouldPlay && !gradient.conf.playing) gradient.play();
      if (!shouldPlay && gradient.conf.playing) gradient.pause();
    };

    let frame2 = requestAnimationFrame(sync);
    return () => cancelAnimationFrame(frame2);
  }, [playing]);

  // one tile pixel per screen pixel, so the grain stays as fine as on the covers
  const grainSize = GRAIN_TILE / (window.devicePixelRatio || 1);

  return (
    <>
      <Box
        component="canvas"
        id={id}
        sx={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",

          // whatamesh reads its starting colours from these CSS variables, once
          "--gradient-color-1": START_COLORS[0],
          "--gradient-color-2": START_COLORS[1],
          "--gradient-color-3": START_COLORS[2],
          "--gradient-color-4": START_COLORS[3],

          pointerEvents: "none",
          ...sx,
        }}
      />
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          backgroundImage: `url(${getGrainTile()})`,
          backgroundSize: `${grainSize}px ${grainSize}px`,
          imageRendering: "pixelated",
          pointerEvents: "none",
        }}
      />
    </>
  );
};
