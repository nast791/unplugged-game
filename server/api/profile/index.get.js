import { defineEventHandler } from 'h3';
import { buildProfile } from '../../builders.js';

// Профиль игрока: имя, аватар, почта, титулы и сводка достижений.
export default defineEventHandler(() => buildProfile());
