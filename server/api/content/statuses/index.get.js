import { defineEventHandler } from 'h3';
import { buildStatusPalette } from '../../../builders.js';

/** Вид статусов для клиента (`/api/content/statuses`); правила — в `shared/constants/statuses.js`. */
export default defineEventHandler(() => buildStatusPalette());
