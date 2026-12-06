/**
 * Конвертер растровых картинок в WebP — правило проекта: любой растр, который попадает в репозиторий
 * (ассет интерфейса, сгенерированный кадр, скриншот), лежит в WebP. PNG/JPEG остаются только как
 * исходник на время работы и в коммит не идут.
 *
 * Запуск: `node tests/support/to-webp.mjs <файл…>` (нужен `sharp` из зависимостей).
 * Каждый файл пишется рядом с исходником тем же именем с `.webp`; исходник не удаляется — его
 * удаляют руками, когда новый файл проверен. Уже `.webp` пропускается.
 */
import { statSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import sharp from 'sharp';

const WEBP = { quality: 90, alphaQuality: 100, effort: 6 };
const RASTER = ['.png', '.jpg', '.jpeg', '.tif', '.tiff', '.avif', '.gif', '.bmp'];

const kb = size => `${Math.round(size / 1024)} КБ`;

const files = process.argv.slice(2);
if (!files.length) {
  console.error('нужен хотя бы один файл: node tests/support/to-webp.mjs <файл…>');
  process.exit(1);
}

let failed = 0;

for (const file of files) {
  const ext = extname(file).toLowerCase();
  if (ext === '.webp') {
    console.log(`${file} — уже WebP`);
    continue;
  }
  if (!RASTER.includes(ext)) {
    console.error(`${file} — не растр (${ext || 'без расширения'}), пропущено`);
    failed += 1;
    continue;
  }

  const out = join(dirname(file), `${basename(file, extname(file))}.webp`);

  try {
    const before = statSync(file).size;
    const info = await sharp(file).webp(WEBP).toFile(out);
    console.log(
      `${file} → ${out} (${info.width}×${info.height}, ${kb(before)} → ${kb(info.size)})`,
    );
  } catch (error) {
    console.error(`${file} — ошибка: ${error.message}`);
    failed += 1;
  }
}

process.exit(failed ? 1 : 0);
