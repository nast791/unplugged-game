import { defineEventHandler } from 'h3';
import { buildBackgrounds } from '../../../builders.js';

/**
 * Фоны экрана партии для клиента: `{ default, items: [{ id, title, tone, url }] }`.
 * Настройки показывают плитки по `url` (картинка ужимается на клиенте), экран берёт `url`,
 * обводки поля — `tone`. Кэш вечный: список меняется только вместе с контентом.
 */
export default defineEventHandler(() => buildBackgrounds());
