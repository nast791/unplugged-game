import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { terrains } from '../../server/content/terrains/index.js';

/**
 * Проба плиток земель: все кадры, объявленные палитрой, рисуются одной картинкой — так их увидит
 * доска. Пекарем скрипт был, пока текстуры собирались из SVG-референсов в `.refs/patterns`; теперь
 * все двенадцать — готовые кадры в `server/content/terrains/images`, и он их только показывает.
 * Имя оставлено историческим, чтобы не менять привычную команду.
 *
 * Раскладка та же, что на доске: кадр кладётся квадратом по размеру клетки и режется кругом.
 * Список берётся из палитры, поэтому проба не расходится с тем, что грузит доска.
 *
 * Запуск: node tests/support/bake-tiles.mjs — PNG пишется в системный temp, путь печатается.
 * Инструмент разработки: в сборку не входит.
 */

const OUT = 'server/content/terrains/images';
const PROBE = join(tmpdir(), 'unplugged-tiles-probe.png');

const main = async () => {
  const probe = Object.values(terrains).map(terrain => ({
    label: terrain.name,
    fill: terrain.color,
    tile: terrain.tile.file,
  }));
  const radius = 100;
  const box = 246;
  const width = probe.length * box;
  const height = 260;
  // пробу рисуем во встроенном PNG: просмотрщик SVG внутри sharp читает WebP не всегда
  const cells = (
    await Promise.all(
      probe.map(async (cell, index) => {
        const cx = index * box + box / 2;
        const cy = 110;
        const png = await sharp(`${OUT}/${cell.tile}`).png().toBuffer();
        const href = `data:image/png;base64,${png.toString('base64')}`;
        // кадр кладётся квадратом по размеру клетки — так же, как это делает доска
        const side = radius * 2;
        return [
          `<clipPath id="clip-${index}"><circle cx="${cx}" cy="${cy}" r="${radius}"/></clipPath>`,
          `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${cell.fill}"/>`,
          `<g clip-path="url(#clip-${index})"><image xlink:href="${href}" x="${cx - side / 2}" y="${cy - side / 2}" width="${side}" height="${side}" preserveAspectRatio="xMidYMid slice"/></g>`,
          `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="#1E293B" stroke-width="3"/>`,
          `<text x="${cx}" y="${cy + radius + 30}" font-family="Arial" font-size="15" text-anchor="middle" fill="#334155">${cell.label}</text>`,
        ].join('\n');
      }),
    )
  ).join('\n');
  await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#eef1f4"/>${cells}</svg>`,
    ),
  )
    .png()
    .toFile(PROBE);

  console.log(`плитки: ${OUT}, проба: ${PROBE}`);
};

await main();
