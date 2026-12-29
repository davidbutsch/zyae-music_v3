import { Canvas, createCanvas } from "canvas";

import { Logger } from "@/loaders";
import config from "@/config";
import { spawn } from "child_process";

// The person (the main subject) in a photo, cut out: for putting words behind them.
// See segment.py (U^2-Net small, ~1.5 s on the Pi).

const SCRIPT = "./src/shared/services/covers/segment.py";
const MODEL_SIZE = 320;

/**
 * A mask of the subject in `image` (a canvas): white where they are, at the image's
 * size, soft at the edges. Null when it could not be made.
 */
export const segmentSubject = async (image: Canvas): Promise<Canvas | null> => {
  try {
    const small = createCanvas(MODEL_SIZE, MODEL_SIZE);
    small.getContext("2d").drawImage(image, 0, 0, MODEL_SIZE, MODEL_SIZE);
    const rgba = small.getContext("2d").getImageData(0, 0, MODEL_SIZE, MODEL_SIZE).data;
    const rgb = Buffer.alloc(MODEL_SIZE * MODEL_SIZE * 3);
    for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
      rgb[j] = rgba[i];
      rgb[j + 1] = rgba[i + 1];
      rgb[j + 2] = rgba[i + 2];
    }

    const mask = await new Promise<Buffer>((resolve, reject) => {
      const python = spawn("python3", [SCRIPT, config.subjectModelPath]);
      const out: Buffer[] = [];
      const errors: Buffer[] = [];
      const timer = setTimeout(() => python.kill(), 60 * 1000);
      python.stdout.on("data", (chunk) => out.push(chunk));
      python.stderr.on("data", (chunk) => errors.push(chunk));
      python.on("error", reject);
      python.on("close", (code) => {
        clearTimeout(timer);
        if (code === 0) resolve(Buffer.concat(out));
        else reject(new Error(Buffer.concat(errors).toString().slice(-500)));
      });
      python.stdin.end(rgb);
    });
    if (mask.length != MODEL_SIZE * MODEL_SIZE) return null;

    // the mask as the alpha of a white image, scaled up to the image's size (smoothly)
    const maskCanvas = createCanvas(MODEL_SIZE, MODEL_SIZE);
    const ctx = maskCanvas.getContext("2d");
    const data = ctx.createImageData(MODEL_SIZE, MODEL_SIZE);
    for (let i = 0; i < mask.length; i++) {
      data.data[i * 4] = data.data[i * 4 + 1] = data.data[i * 4 + 2] = 255;
      data.data[i * 4 + 3] = mask[i];
    }
    ctx.putImageData(data, 0, 0);
    const full = createCanvas(image.width, image.height);
    const fullCtx = full.getContext("2d");
    fullCtx.imageSmoothingEnabled = true;
    fullCtx.drawImage(maskCanvas, 0, 0, image.width, image.height);
    return full;
  } catch (err) {
    Logger.error(`Finding the subject of a photo failed: ${err}`);
    return null;
  }
};
