import { CanvasRenderingContext2D, Image } from "canvas";

/**
 * The record at full resolution (the album art is not pixelated): the art on a
 * disc with a crisp dark rim, faint grooves, a label ring, a glint, and a hole the
 * mast shows through. Drawn between the scene's background and its tower.
 */
export const drawSmoothRecord = (
  ctx: CanvasRenderingContext2D,
  art: Image,
  cx: number,
  cy: number,
  r: number,
  /** one scene pixel, for the rim's width */
  pixel: number
) => {
  // big enough to see, for the beacon to sit in
  const hole = Math.max(pixel * 3, r * 0.1);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.arc(cx, cy, hole, 0, Math.PI * 2, true);
  ctx.clip("evenodd");

  const side = Math.min(art.width, art.height);
  ctx.drawImage(
    art,
    (art.width - side) / 2,
    (art.height - side) / 2,
    side,
    side,
    cx - r,
    cy - r,
    r * 2,
    r * 2
  );

  // grooves, outside the label
  const label = r * 0.32;
  ctx.lineWidth = 1;
  for (let g = label + r * 0.08; g < r - pixel * 1.5; g += r * 0.07) {
    ctx.beginPath();
    ctx.arc(cx, cy, g, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(0,0,0,.16)";
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, label, 0, Math.PI * 2);
  ctx.lineWidth = pixel * 0.5;
  ctx.strokeStyle = "rgba(0,0,0,.3)";
  ctx.stroke();

  // a glint: light catching the grooves up and to the right
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r, -0.8 - 0.18, -0.8 + 0.18);
  ctx.closePath();
  ctx.fillStyle = "rgba(255,255,255,.14)";
  ctx.fill();

  // the hole's edge
  ctx.beginPath();
  ctx.arc(cx, cy, hole + pixel / 4, 0, Math.PI * 2);
  ctx.lineWidth = pixel / 2;
  ctx.strokeStyle = "rgba(0,0,0,.45)";
  ctx.stroke();

  // the rim: one scene pixel wide, so it sits with the pixel art
  ctx.beginPath();
  ctx.arc(cx, cy, r - pixel / 2, 0, Math.PI * 2);
  ctx.lineWidth = pixel;
  ctx.strokeStyle = "rgba(0,0,0,.55)";
  ctx.stroke();
  ctx.restore();
};
