import { defineEventHandler } from 'h3';
import { buildAchievementCatalog } from '../../../builders.js';

// Каталог достижений: id, название, картинка, описание, счётчик, награда и зависимость.
export default defineEventHandler(() => buildAchievementCatalog());
