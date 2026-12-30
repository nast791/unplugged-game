import { defineEventHandler } from 'h3';
import { buildProfile } from '../../builders.js';
import { loadProfileStore } from '../../profile-store.js';

// Профиль игрока: имя, аватар, почта, титулы и сводка достижений.
export default defineEventHandler(() => {
  loadProfileStore();
  return buildProfile();
});
