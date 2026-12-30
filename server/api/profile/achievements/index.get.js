import { createError, defineEventHandler, getQuery } from 'h3';
import {
  ACHIEVEMENT_FILTER_IDS,
  DEFAULT_ACHIEVEMENT_FILTER,
} from '#shared/constants/achievements.js';
import { buildProfileAchievements } from '../../../builders.js';
import { loadProfileStore } from '../../../profile-store.js';

// Достижения игрока с серверной фильтрацией: all, completed или incomplete.
export default defineEventHandler(event => {
  const raw = getQuery(event).filter;
  const filter = raw == null || raw === '' ? DEFAULT_ACHIEVEMENT_FILTER : String(raw);
  if (!ACHIEVEMENT_FILTER_IDS.includes(filter)) {
    throw createError({ statusCode: 400, message: `неизвестный фильтр достижений: "${filter}"` });
  }
  loadProfileStore();
  return buildProfileAchievements(filter);
});
