import { defineEventHandler } from 'h3';
import { buildTerrainPalette } from '../../../builders.js';

/**
 * Палитра земель для клиента: `{ [id]: { id, name, color, tile } }`. Доска, подсказки и плашки
 * героя берут цвета и имена отсюда, а не из сборки: земля приходит главой, и клиент не должен
 * знать её заранее. Кэш вечный — палитра меняется только вместе с контентом.
 */
export default defineEventHandler(() => buildTerrainPalette());
