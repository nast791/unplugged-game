#!/usr/bin/env node
/**
 * Кадр гекса героя из присланного квадратного PNG с прозрачным фоном: вырезает квадрат исходника
 * и пишет WebP с альфой 512², без добавленного поля и масштабирования.
 *
 *   node scripts/hex-avatar.mjs .workbuddy/generated-images/dorothy-hex-source.png dorothy
 *
 * Второй аргумент — id героя (файл ляжет в `server/content/heroes/<id>/images/avatar-<id>-hex.webp`)
 * или готовый путь к .webp. `--crop` — сторона квадрата в исходнике (весь исходник), `--scale` — доля
 * кадра под арт (1), `--center` — центр кадра по X (середина исходника), `--quality` (92).
 *
 * Порядок работы целиком — `.docs/skills/hex-avatar/SKILL.md`.
 */
import { access, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const SIZE = 512;

const args = process.argv.slice(2);
const paths = args.filter(arg => !arg.startsWith('--'));
const option = (name, fallback) => {
  const found = args.find(arg => arg.startsWith(`--${name}=`));
  return found ? Number(found.split('=')[1]) : fallback;
};

const [sourcePath, target] = paths;
if (!sourcePath || !target) {
  console.error('укажи исходник и героя (id или путь к .webp)');
  process.exit(1);
}

const source = path.resolve(ROOT, sourcePath);
const meta = await sharp(source).metadata();
if (!meta.width || !meta.height) {
  console.error(`не читается как картинка: ${sourcePath}`);
  process.exit(1);
}

const crop = Math.round(option('crop', Math.min(meta.width, meta.height)));
const scale = option('scale', 1);
const quality = option('quality', 92);
if (crop > Math.min(meta.width, meta.height)) {
  console.error(`кадр ${crop} больше исходника ${meta.width}×${meta.height}`);
  process.exit(1);
}

const centerX = option('center', Math.round(meta.width / 2));
const left = Math.min(Math.max(0, Math.round(centerX - crop / 2)), meta.width - crop);

const output = target.endsWith('.webp')
  ? path.resolve(ROOT, target)
  : path.join(ROOT, 'server/content/heroes', target, 'images', `avatar-${target}-hex.webp`);
try {
  await access(path.dirname(output));
} catch {
  console.error(`нет папки арта героя: ${path.relative(ROOT, path.dirname(output))}`);
  process.exit(1);
}

const base = await sharp(source)
  .ensureAlpha()
  .extract({ left, top: 0, width: crop, height: crop })
  .resize(SIZE, SIZE, { kernel: 'lanczos3' })
  .png()
  .toBuffer();

const side = Math.round(SIZE * scale);
const art = await sharp(base).resize(side, side, { kernel: 'lanczos3' }).png().toBuffer();

const composed = await sharp({
  create: { width: SIZE, height: SIZE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
})
  .composite([{ input: art, left: Math.round((SIZE - side) / 2), top: SIZE - side }])
  .png()
  .toBuffer();

await mkdir(path.dirname(output), { recursive: true });
await writeFile(
  output,
  await sharp(composed).webp({ quality, effort: 6, alphaQuality: 100 }).toBuffer(),
);

console.log(
  `${path.relative(ROOT, output)}: ${SIZE}×${SIZE}, кадр ${crop}, арт ${Math.round(scale * 100)}%`,
);
