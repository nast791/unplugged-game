import { createError, defineEventHandler, readBody } from 'h3';
import { DEFAULT_PROFILE_AVATAR, PROFILE_AVATAR_ICONS } from '#shared/constants/ui.js';
import { buildProfile, profileHeroAvatars } from '../../builders.js';
import { updatePlayerProfile } from '../../content/profile/index.js';
import { validateHeroCosmetics } from '../../hero-cosmetics.js';
import { loadProfileStore, saveProfileStore } from '../../profile-store.js';

// Сохранение профиля: имя, аватар, титул и косметика героев; остальные поля принадлежат серверу.
export default defineEventHandler(async event => {
  const body = (await readBody(event)) ?? {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw createError({ statusCode: 400, message: 'ожидается объект профиля' });
  }

  const patch = {};
  if ('name' in body) patch.name = body.name;
  if ('avatar' in body) patch.avatar = body.avatar;
  if ('titleId' in body) patch.titleId = body.titleId;
  if ('heroCosmetics' in body) {
    try {
      patch.heroCosmetics = validateHeroCosmetics(body.heroCosmetics);
    } catch (error) {
      throw createError({
        statusCode: 400,
        message: error instanceof Error ? error.message : 'настройки героев не сохранены',
      });
    }
  }
  if (!Object.keys(patch).length) {
    throw createError({ statusCode: 400, message: 'нечего сохранять' });
  }

  try {
    loadProfileStore();
    const allowedAvatars = [
      DEFAULT_PROFILE_AVATAR,
      ...PROFILE_AVATAR_ICONS,
      ...profileHeroAvatars().map(avatar => avatar.image),
    ];
    updatePlayerProfile(patch, { allowedAvatars });
    saveProfileStore();
  } catch (error) {
    throw createError({
      statusCode: 400,
      message: error instanceof Error ? error.message : 'профиль не сохранён',
    });
  }

  return buildProfile();
});
