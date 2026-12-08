import { defineEventHandler } from 'h3';
import { buildTips } from '../../builders.js';

/**
 * Советы лобби для клиента: `{ items: [строка] }`. Кэш вечный: список меняется только вместе
 * с контентом.
 */
export default defineEventHandler(() => buildTips());
