/**
 * Texturile temei, generate din cod (desen propriu, fără nicio fotografie sau lucrare preluată), deci fără restricții de
 * redistribuire. Rulare, din rădăcina proiectului: node scripts/theme-textures.mjs
 * Zgomot periodic (dalele se repetă fără cusătură), cu sămânță fixă: același rezultat la fiecare rulare.
 */
/* global Buffer, URL */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(new URL("../packages/core/package.json", import.meta.url));
const sharp = require("sharp");

let seed = 20261227;
const random = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};

/** Reflexele de pe fundul bazinului: muchiile dintre celule (Worley), pe o dală care se închide pe toate laturile. */
function caustics(size, cells) {
  const step = size / cells;
  const points = [];
  for (let y = 0; y < cells; y++)
    for (let x = 0; x < cells; x++)
      points.push([(x + 0.15 + 0.7 * random()) * step, (y + 0.15 + 0.7 * random()) * step]);
  const wrap = (d) => d - size * Math.round(d / size);
  const data = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // ondulare periodică, ca liniile să nu fie drepte
      const u = x + 7 * Math.sin((2 * Math.PI * 3 * y) / size);
      const v = y + 7 * Math.sin((2 * Math.PI * 2 * x) / size);
      let first = Infinity;
      let second = Infinity;
      for (const [px, py] of points) {
        const d = Math.hypot(wrap(u - px), wrap(v - py));
        if (d < first) [first, second] = [d, first];
        else if (d < second) second = d;
      }
      const edge = Math.max(0, 1 - (second - first) / (step * 0.34));
      const at = (y * size + x) * 4;
      data.fill(255, at, at + 3);
      data[at + 3] = Math.round(255 * Math.pow(edge, 2.6));
    }
  }
  return data;
}

/** Abur: zgomot moale periodic, întins pe verticală, transparent în cea mai mare parte. */
function steam(width, height) {
  const grid = (nx, ny) => {
    const values = Array.from({ length: nx * ny }, random);
    const smooth = (t) => t * t * (3 - 2 * t);
    return (x, y) => {
      const gx = (x / width) * nx;
      const gy = (y / height) * ny;
      const x0 = Math.floor(gx) % nx;
      const y0 = Math.floor(gy) % ny;
      const x1 = (x0 + 1) % nx;
      const y1 = (y0 + 1) % ny;
      const tx = smooth(gx - Math.floor(gx));
      const ty = smooth(gy - Math.floor(gy));
      const top = values[y0 * nx + x0] * (1 - tx) + values[y0 * nx + x1] * tx;
      const bottom = values[y1 * nx + x0] * (1 - tx) + values[y1 * nx + x1] * tx;
      return top * (1 - ty) + bottom * ty;
    };
  };
  const layers = [
    [grid(3, 4), 0.55],
    [grid(6, 7), 0.3],
    [grid(12, 13), 0.15],
  ];
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const bend = 24 * Math.sin((2 * Math.PI * 2 * y) / height);
      const value = layers.reduce(
        (sum, [at, weight]) => sum + weight * at((x + bend + width) % width, y),
        0,
      );
      const alpha = Math.max(0, Math.min(1, (value - 0.45) * 2.4));
      const at = (y * width + x) * 4;
      data.fill(255, at, at + 3);
      data[at + 3] = Math.round(230 * alpha);
    }
  }
  return data;
}

const assets = new URL("../apps/web/src/themes/stone-water/assets/", import.meta.url);
const here = (name) => fileURLToPath(new URL(name, assets));
for (const [name, width, height, pixels] of [
  ["caustics.webp", 420, 420, caustics(420, 5)],
  ["steam.webp", 384, 576, steam(384, 576)],
]) {
  const file = await sharp(pixels, { raw: { width, height, channels: 4 } })
    .webp({ quality: 62, alphaQuality: 70, effort: 6 })
    .toBuffer();
  writeFileSync(here(name), file);
  console.log(name, file.length, "octeți");
}
