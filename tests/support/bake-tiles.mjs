import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { terrains } from '../../server/content/terrains/index.js';

/**
 * Растровые плитки текстур для земель, которые владелец выбрал картинками: вода, лес, лава —
 * собираются из свободных SVG-референсов в `.refs/patterns`. Плитка — квадрат со стороной
 * `CELLS`, доска кладёт её на клетку и обрезает сектором земли.
 *
 * Лёд, горы, пустыня, кристаллы, болото, грибная поросль, маковые поля, мёртвые земли и джунгли
 * пекарь **не собирает**: это цельные кадры 1024, они лежат в `server/content/terrains/images` как
 * есть (у сцен `fit: 'square'` в палитре). В пробу они всё равно попадают — чтобы видны были все.
 *
 * Лава — кинцуги: фон уводим в коричневый, жилы остаются золотыми.
 *
 * Формат — WebP: акварельному песку и мрамору воды в нём в разы легче PNG при том же виде,
 * прозрачность лавы он тоже держит. Сторона плитки 512 — вдвое больше, чем нужно клетке на экране
 * (радиус до 64 при diameter 1.05 даёт ~134 px): запас на экраны с двойной плотностью и на зум доски.
 * Эталон вида — сами плитки в контенте; скрипт пишет пробу для просмотра глазами.
 *
 * Запуск: node tests/support/bake-tiles.mjs
 * Инструмент разработки: в сборку не входит.
 */

const OUT = 'server/content/terrains/images';
// проба для просмотра глазами: проект не мусорим, кладём её в системный temp
const PROBE = join(tmpdir(), 'unplugged-tiles-probe.png');
const CELLS = 512;

const SOURCES = {
  water: '.refs/patterns/water-texture.svg',
  forest: '.refs/patterns/forest-branches.webp',
  kintsugi: '.refs/patterns/lava-kintsugi.jpg',
};

// качество WebP: акварельному песку и мрамору воды хватает 80 (на клетке это 134 px из 512),
// лаве — выше: у неё тонкие линии
const WEBP = { quality: 80, alphaQuality: 100, effort: 6 };
const WEBP_DETAIL = { quality: 88, alphaQuality: 100, effort: 6 };

const clamp = value => Math.max(0, Math.min(255, Math.round(value)));

/**
 * Дуотон: яркость исходника раскладываем между двумя цветами. Так у воды остаётся вся фактура
 * (глубина и пена), но цвет клетки — палитровый, а не тёмно-синий, как в исходнике.
 */
const duotone = (data, dark, light) => {
  const rgb = Buffer.alloc(data.length * 3);
  for (let index = 0; index < data.length; index += 1) {
    const mix = data[index] / 255;
    rgb[index * 3] = clamp(dark[0] + (light[0] - dark[0]) * mix);
    rgb[index * 3 + 1] = clamp(dark[1] + (light[1] - dark[1]) * mix);
    rgb[index * 3 + 2] = clamp(dark[2] + (light[2] - dark[2]) * mix);
  }
  return rgb;
};

/**
 * Непрозрачная плитка из фотографичной фактуры: квадратный кроп по центру (доска кладёт плитку
 * на квадрат, вытянутый исходник на ней сплющился бы), затем дуотон в цвета земли.
 */
const toneTile = async ({ file, crop, dark, light, brightness = 1, density = null }) => {
  const source = sharp(file, density ? { density } : {});
  if (crop) source.extract(crop);
  const { data, info } = await source
    .resize(CELLS, CELLS, { fit: 'fill' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const rgb = brightness === 1 ? data : data.map(value => clamp(value * brightness));
  const tinted = duotone(rgb, dark, light);
  return sharp(tinted, { raw: { width: info.width, height: info.height, channels: 3 } })
    .png()
    .toBuffer();
};

/**
 * Плитка из чёрного рисунка с прозрачностью: цвет ветвей задаём сами, альфу берём из исходника
 * (можно усилить). Такая плитка ложится поверх заливки земли, и просветы остаются цветом земли.
 */
const branchTile = async ({ file, crop, size = CELLS, color, boost = 1 }) => {
  const source = sharp(file);
  if (crop) source.extract(crop);
  const { data, info } = await source
    .resize(size, size, { fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const rgba = Buffer.alloc(info.width * info.height * 4);
  for (let index = 0; index < info.width * info.height; index += 1) {
    rgba[index * 4] = color[0];
    rgba[index * 4 + 1] = color[1];
    rgba[index * 4 + 2] = color[2];
    rgba[index * 4 + 3] = Math.max(0, Math.min(255, Math.round(data[index * 4 + 3] * boost)));
  }
  return sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png()
    .toBuffer();
};

/**
 * Непрозрачная плитка «фон + жилы»: яркость исходника ведёт от цвета фона к цвету жил.
 * Так у кинцуги коричневый фон остаётся фактурным, а жилы — золотыми.
 */
const veinTile = async ({ file, ground, vein, size = CELLS }) => {
  const { data } = await sharp(file)
    .resize(size, size, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const rgb = Buffer.alloc(size * size * 3);
  for (let index = 0; index < size * size; index += 1) {
    const lum = 0.299 * data[index * 3] + 0.587 * data[index * 3 + 1] + 0.114 * data[index * 3 + 2];
    const mix = Math.max(0, Math.min(1, (lum - 55) / 120));
    for (let channel = 0; channel < 3; channel += 1) {
      const value = ground[channel] + (vein[channel] - ground[channel]) * mix;
      rgb[index * 3 + channel] = Math.max(0, Math.min(255, Math.round(value)));
    }
  }
  return sharp(rgb, { raw: { width: size, height: size, channels: 3 } })
    .png()
    .toBuffer();
};

const main = async () => {
  mkdirSync(OUT, { recursive: true });

  // лава: кинцуги — фон уводим в коричневый, жилы остаются золотыми
  const veins = await veinTile({
    file: SOURCES.kintsugi,
    ground: [124, 47, 36],
    vein: [245, 197, 78],
  });
  await sharp(veins).webp(WEBP_DETAIL).toFile(`${OUT}/lava-veins.webp`);

  // лес: силуэты ветвей из исходника — чёрная тушь с прозрачностью, поэтому кладём их
  // поверх заливки земли: цвет задаём сами, сквозь просветы видно зелёный
  await sharp(
    await branchTile({
      file: SOURCES.forest,
      crop: { left: 620, top: 120, width: 760, height: 760 },
      color: [22, 84, 44],
      boost: 1.15,
    }),
  )
    .webp({ quality: 80, alphaQuality: 90, effort: 6 })
    .toFile(`${OUT}/forest-canopy.webp`);

  // вода: мраморная фактура исходника в цветах палитры — глубокая вода и пена
  const water = await toneTile({
    file: SOURCES.water,
    crop: { left: 262, top: 0, width: 675, height: 675 },
    // цвета ближе к исходнику: глубокая вода — сланец, пена — холодный белый
    dark: [16, 60, 78],
    light: [186, 224, 232],
  });
  await sharp(water).webp(WEBP).toFile(`${OUT}/water-marble.webp`);

  // в пробу идут все плитки палитры, включая те, что пекарь не собирает: список берём из контента,
  // чтобы проба не расходилась с тем, что грузит доска
  const probe = Object.values(terrains).map(terrain => ({
    label: terrain.name,
    fill: terrain.color,
    tile: terrain.tile.file,
    square: terrain.tile.fit === 'square',
    diameter: terrain.tile.diameter ?? 1,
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
        // цельная сцена кладётся квадратом по клетке, повторяемая плитка — с запасом `diameter`
        const side = cell.square ? radius * 2 : radius * 2 * cell.diameter;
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
