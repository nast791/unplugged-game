import { defineEventHandler } from 'h3';
import { buildSeason } from '../../builders.js';

/**
 * Текущий сезон для клиента: номер, название и описание. Кэш вечный — сезон меняется вместе с контентом.
 */
export default defineEventHandler(() => buildSeason());
