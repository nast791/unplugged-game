import sharp from 'sharp';
import { colorLuminance } from '#shared/helpers/color.js';
import { BOARD_STROKE } from '#shared/constants/tuning.js';

/**
 * Тон фона для записи в контенте (`server/content/backgrounds/index.js`): мерит картинку и говорит, какая
 * обводка на ней читается — светлая (тон `dark`) или тёмная (`light`). Тон — данные об ассете, поэтому его
 * вписывают в контент руками, а скрипт только считает.
 *
 * Запуск: `node tests/support/image-tone.mjs server/content/backgrounds/images/screen-dark.webp`
 * (нужен `sharp` из зависимостей).
 *
 * Меряется **медиана** яркости по сетке 16×16: средняя врёт, когда засветы стоят по углам, а поле —
 * в центре. Тон выбирается по контрасту WCAG: побеждает обводка, которая на этом фоне контрастнее.
 */
const FILE = process.argv[2] ?? 'server/content/backgrounds/images/screen-dark.webp';
const SIDE = 16;

const srgbToLinear = value => {
  const channel = value / 255;
  return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
};

const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

const { data, info } = await sharp(FILE)
  .resize(SIDE, SIDE, { fit: 'cover' })
  .raw()
  .toBuffer({ resolveWithObject: true });

const luminances = [];
for (let index = 0; index < data.length; index += info.channels) {
  const [r, g, b] = [data[index], data[index + 1], data[index + 2]].map(srgbToLinear);
  luminances.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
}
luminances.sort((a, b) => a - b);

const median = luminances[Math.floor(luminances.length / 2)] ?? 0;
const withDarkTone = contrast(colorLuminance(BOARD_STROKE.dark.edge), median);
const withLightTone = contrast(colorLuminance(BOARD_STROKE.light.edge), median);
const tone = withDarkTone >= withLightTone ? 'dark' : 'light';

console.log(`фон: ${FILE}`);
console.log(`тон: ${tone}`);
