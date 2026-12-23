import { createError, defineEventHandler, readBody } from 'h3';
import { buildProfile } from '../../builders.js';
import { updatePlayerProfile } from '../../content/profile/index.js';

// Сохранение профиля: принимаем только имя и аватар, остальные поля принадлежат серверу.
export default defineEventHandler(async event => {
  const body = (await readBody(event)) ?? {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw createError({ statusCode: 400, message: 'ожидается объект профиля' });
  }

  const patch = {};
  if ('name' in body) patch.name = body.name;
  if ('avatar' in body) patch.avatar = body.avatar;
  if (!Object.keys(patch).length) {
    throw createError({ statusCode: 400, message: 'нечего сохранять' });
  }

  try {
    updatePlayerProfile(patch);
  } catch (error) {
    throw createError({
      statusCode: 400,
      message: error instanceof Error ? error.message : 'профиль не сохранён',
    });
  }

  return buildProfile();
});
