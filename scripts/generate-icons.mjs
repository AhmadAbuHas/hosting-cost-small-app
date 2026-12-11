// Renders the app mark (three ledger bars on an ink square) into the PNG icons the PWA needs.
// Run: node scripts/generate-icons.mjs
import sharp from "sharp";
import { mkdir } from "node:fs/promises";

const INK = "#17181c";
const ACCENT = "#34b98a";

function svg(size, { fullBleed, inset }) {
  const radius = fullBleed ? 0 : size * 0.225;
  const box = size * (1 - inset * 2);
  const x0 = size * inset;
  const padX = box * 0.22;
  const barH = box * 0.1;
  const gap = box * 0.085;
  const totalH = barH * 3 + gap * 2;
  const y0 = (size - totalH) / 2;
  const w = box - padX * 2;
  const bars = [
    { w: w, color: ACCENT, opacity: 1 },
    { w: w * 0.75, color: "#ffffff", opacity: 0.9 },
    { w: w * 0.5, color: "#ffffff", opacity: 0.6 },
  ]
    .map(
      (b, i) =>
        `<rect x="${x0 + padX}" y="${y0 + i * (barH + gap)}" width="${b.w}" height="${barH}" rx="${barH / 2}" fill="${b.color}" fill-opacity="${b.opacity}"/>`,
    )
    .join("");
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
      `<rect width="${size}" height="${size}" rx="${radius}" fill="${INK}"/>${bars}</svg>`,
  );
}

const targets = [
  { file: "public/icons/icon-192.png", size: 192, fullBleed: false, inset: 0 },
  { file: "public/icons/icon-512.png", size: 512, fullBleed: false, inset: 0 },
  { file: "public/icons/maskable-512.png", size: 512, fullBleed: true, inset: 0.1 },
  { file: "src/app/apple-icon.png", size: 180, fullBleed: true, inset: 0 },
  { file: "src/app/icon.png", size: 64, fullBleed: false, inset: 0 },
];

await mkdir("public/icons", { recursive: true });
for (const t of targets) {
  await sharp(svg(t.size, t)).png().toFile(t.file);
  console.log("wrote", t.file);
}
