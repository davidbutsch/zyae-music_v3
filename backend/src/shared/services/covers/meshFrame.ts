// A still frame of whatamesh, the player's animated gradient, computed on the CPU so
// mix covers look like the player. Same mesh, same noise (Ashima simplex, ported from
// whatamesh's GLSL), same settings and draw order as the library.
//
// Where its look comes from: the gradient is a plane of 36×96 cells (at 600×600).
// Each vertex gets a colour from noise (soft colour areas) and is pushed upwards by
// more noise. Rows are drawn top to bottom without a depth test, so where a lower row
// is pushed up over the rows above, it covers them: that fold is the sharp edge.

export type RGB = [number, number, number];

const mod289 = (x: number) => x - Math.floor(x * (1 / 289)) * 289;
const permute = (x: number) => mod289((x * 34 + 1) * x);

/** Ashima simplex noise, as in whatamesh's shader: −1…1. */
const snoise = (vx: number, vy: number, vz: number) => {
  const Cx = 1 / 6,
    Cy = 1 / 3;
  const s = (vx + vy + vz) * Cy;
  let ix = Math.floor(vx + s),
    iy = Math.floor(vy + s),
    iz = Math.floor(vz + s);
  const t = (ix + iy + iz) * Cx;
  const x0 = vx - ix + t,
    y0 = vy - iy + t,
    z0 = vz - iz + t;

  // step(x0.yzx, x0.xyz)
  const gx = x0 >= y0 ? 1 : 0,
    gy = y0 >= z0 ? 1 : 0,
    gz = z0 >= x0 ? 1 : 0;
  const lx = 1 - gx,
    ly = 1 - gy,
    lz = 1 - gz;
  // i1 = min(g.xyz, l.zxy), i2 = max(g.xyz, l.zxy)
  const i1 = [Math.min(gx, lz), Math.min(gy, lx), Math.min(gz, ly)];
  const i2 = [Math.max(gx, lz), Math.max(gy, lx), Math.max(gz, ly)];
  const corners = [
    [x0, y0, z0],
    [x0 - i1[0] + Cx, y0 - i1[1] + Cx, z0 - i1[2] + Cx],
    [x0 - i2[0] + Cy, y0 - i2[1] + Cy, z0 - i2[2] + Cy],
    [x0 - 0.5, y0 - 0.5, z0 - 0.5],
  ];

  ix = mod289(ix);
  iy = mod289(iy);
  iz = mod289(iz);
  const perm = (a: number, b: number, c: number) =>
    permute(permute(permute(iz + c) + iy + b) + ix + a);
  const p = [
    perm(0, 0, 0),
    perm(i1[0], i1[1], i1[2]),
    perm(i2[0], i2[1], i2[2]),
    perm(1, 1, 1),
  ];

  // ns = n_ * D.wyz - D.xzx, with n_ = 1/7 and D = (0, 0.5, 1, 2)
  const n_ = 0.142857142857;
  const nsx = n_ * 2,
    nsy = n_ * 0.5 - 1,
    nsz = n_;

  let sum = 0;
  for (let k = 0; k < 4; k++) {
    const j = p[k] - 49 * Math.floor(p[k] * nsz * nsz);
    const xi = Math.floor(j * nsz),
      yi = Math.floor(j - 7 * xi);
    let gxk = xi * nsx + nsy,
      gyk = yi * nsx + nsy;
    const h = 1 - Math.abs(gxk) - Math.abs(gyk);
    const sh = h <= 0 ? -1 : 0;
    gxk += (Math.floor(gxk) * 2 + 1) * sh;
    gyk += (Math.floor(gyk) * 2 + 1) * sh;
    const norm =
      1.79284291400159 - 0.85373472095314 * (gxk * gxk + gyk * gyk + h * h);

    const [px, py, pz] = corners[k];
    let m = Math.max(0.6 - (px * px + py * py + pz * pz), 0);
    m *= m;
    sum += m * m * norm * (gxk * px + gyk * py + h * pz);
  }
  return 42 * sum;
};

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

type Vertex = { x: number; y: number; color: RGB };

/**
 * Renders one frame as RGBA pixels. `colors`: the base colour and three wave
 * colours (0-255), as in the player. `t` is whatamesh's clock (it starts at
 * 1253106): each value is a different frame.
 */
export const renderMeshFrame = (
  colors: RGB[],
  {
    size = 600,
    t = 1253106,
    seed = 5,
    supersample = 2,
  }: { size?: number; t?: number; seed?: number; supersample?: number } = {}
): Uint8ClampedArray => {
  // whatamesh's settings
  const amp = 320,
    freqX = 14e-5,
    freqY = 29e-5;
  const time = t * 5e-6;
  const xSeg = Math.ceil(size * 0.06),
    ySeg = Math.ceil(size * 0.16);

  const unit = colors.map((color) => color.map((v) => v / 255) as RGB);
  const layers = unit.slice(1).map((color, i) => {
    const e = i + 1,
      n = unit.length;
    return {
      color,
      freq: [2 + e / n, 3 + e / n],
      speed: 11 + 0.3 * e,
      flow: 6.5 + 0.3 * e,
      seed: seed + 10 * e,
      floor: 0.1,
      ceil: 0.63 + 0.07 * e,
    };
  });

  const W = size * supersample;
  const vertices: Vertex[] = [];
  for (let row = 0; row <= ySeg; row++)
    for (let col = 0; col <= xSeg; col++) {
      const uNorm = (col / xSeg) * 2 - 1,
        vNorm = 1 - (row / ySeg) * 2;
      const nx = size * uNorm * freqX,
        ny = size * vNorm * freqY;

      // the plane's lift: fades out at the top and bottom, never below 0
      let lift = snoise(nx * 3 + time * 3, ny * 4, time * 10 + seed) * amp;
      lift *= 1 - Math.pow(Math.abs(vNorm), 2);
      lift = Math.max(0, lift);
      const y = (size / 2) * vNorm + lift;

      let color = unit[0];
      for (const layer of layers) {
        const n = smoothstep(
          layer.floor,
          layer.ceil,
          snoise(
            nx * layer.freq[0] + time * layer.flow,
            ny * layer.freq[1],
            time * layer.speed + layer.seed
          ) /
            2 +
            0.5
        );
        const a = Math.pow(n, 4);
        color = color.map((c, i) => layer.color[i] * a + c * (1 - a)) as RGB;
      }

      // orthographic: x right, y up, centred
      vertices.push({
        x: (uNorm / 2 + 0.5) * W,
        y: (0.5 - y / size) * W,
        color,
      });
    }

  // triangles in whatamesh's order (row by row, top first), later ones on top
  const buffer = new Float32Array(W * W * 3);
  const triangle = (a: Vertex, b: Vertex, c: Vertex) => {
    const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
    if (Math.abs(area) < 1e-9) return;
    const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)));
    const maxX = Math.min(W - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)));
    const maxY = Math.min(W - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    for (let py = minY; py <= maxY; py++)
      for (let px = minX; px <= maxX; px++) {
        const x = px + 0.5,
          y = py + 0.5;
        const w0 = ((b.x - x) * (c.y - y) - (c.x - x) * (b.y - y)) / area;
        const w1 = ((c.x - x) * (a.y - y) - (a.x - x) * (c.y - y)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
        const o = (py * W + px) * 3;
        for (let i = 0; i < 3; i++)
          buffer[o + i] = a.color[i] * w0 + b.color[i] * w1 + c.color[i] * w2;
      }
  };
  for (let row = 0; row < ySeg; row++)
    for (let col = 0; col < xSeg; col++) {
      const i = row * (xSeg + 1) + col;
      triangle(vertices[i], vertices[i + 1 + xSeg], vertices[i + 1]);
      triangle(vertices[i + 1], vertices[i + 1 + xSeg], vertices[i + 2 + xSeg]);
    }

  // average the supersampled pixels: smooth fold edges
  const pixels = new Uint8ClampedArray(size * size * 4);
  const samples = supersample * supersample;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let r = 0,
        g = 0,
        b = 0;
      for (let dy = 0; dy < supersample; dy++)
        for (let dx = 0; dx < supersample; dx++) {
          const o = ((y * supersample + dy) * W + x * supersample + dx) * 3;
          r += buffer[o];
          g += buffer[o + 1];
          b += buffer[o + 2];
        }
      const o = (y * size + x) * 4;
      pixels[o] = (r / samples) * 255;
      pixels[o + 1] = (g / samples) * 255;
      pixels[o + 2] = (b / samples) * 255;
      pixels[o + 3] = 255;
    }
  return pixels;
};
