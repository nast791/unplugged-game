import sharp from 'sharp';
import { colorLuminance } from '#shared/constants/terrain.js';
import { BOARD_STROKE } from '#shared/constants/tuning.js';

/**
 * Тон фона для `SCREEN_BG.tone` (`shared/constants/tuning.js`): мерит картинку и говорит, какая обводка
 * на ней читается — светлая (тон фона `dark`) или тёмная (`light`). Тон не измеряется в браузере:
 * он данные об ассете, поэтому его вписывают сюда руками, а скрипт только считает.
 *
 * Запуск: `node tests/support/image-tone.mjs public/images/screen.webp` (нужен `sharp` из зависимостей).
 *
 * Меряется **медиана** яркости по сетке 16×16: средняя врёт, когда засветы стоят по углам, а поле —
 * в центре. Контраст — та же формула WCAG, что и у цвета подписи клетки (`colorLuminance` в
 * `shared/constants/terrain.js`).
 */
const FILE = process.argv[2] ?? 'public/images/screen.webp';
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
const darkToneStroke = colorLuminance(BOARD_STROKE.dark.edge);
const lightToneStroke = colorLuminance(BOARD_STROKE.light.edge);
const withDarkTone = contrast(darkToneStroke, median);
const withLightTone = contrast(lightToneStroke, median);
const tone = withDarkTone >= withLightTone ? 'dark' : 'light';

console.log(`фон: ${FILE}`);
console.log(`яркость (медиана по ${SIDE}×${SIDE}): ${median.toFixed(3)}`);
console.log(`контраст с обводкой тёмного тона ${BOARD_STROKE.dark.edge}: ${withDarkTone.toFixed(2)}`);
console.log(`контраст с обводкой светлого тона ${BOARD_STROKE.light.edge}: ${withLightTone.toFixed(2)}`);
console.log(`тон для SCREEN_BG.tone: ${tone}`);
