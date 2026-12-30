import {
  DEFAULT_PROFILE_AVATAR,
  DEFAULT_PROFILE_TITLE,
  PROFILE_AVATAR_ICONS,
} from '#shared/constants/ui.js';
import {
  HERO_COSMETIC_CATEGORIES,
  emptyHeroCosmetics,
  mergeHeroCosmetics,
} from '#shared/constants/cosmetics.js';

// Профиль игрока на сервере: пока игрок один и данные лежат в памяти процесса, как и партии.
// stats — сырые накопленные метрики, achievements — только факт выполнения и дата; прогресс
// достижений считается из stats в server/achievements.js.
export const playerProfile = {
  id: 'player-1',
  name: 'Элисиф',
  avatar: DEFAULT_PROFILE_AVATAR,
  email: 'elisif@unplugged.game',
  currency: 0,
  heroCosmetics: emptyHeroCosmetics(),
  createdAt: '2026-09-01T12:00:00.000Z',
  titles: [],
  titleId: 'novice',
  campaign: null,
  heroStats: {},
  stats: {
    matchesPlayed: 0,
    wins: 0,
    duelsPlayed: 0,
    teamGamesPlayed: 0,
    damageDealt: 0,
    terrainCellsCreated: 0,
    perfectWins: 0,
    winsWithAllCardTypes: 0,
    campaignChaptersCompleted: 0,
    heroesBought: 0,
  },
  battleBadges: [],
  achievements: {},
};

/** Доступные титулы профиля: у нового игрока один — «Новичок». */
export const profileTitles = profile => {
  const titles = (profile?.titles ?? []).map(title => ({
    id: String(title?.id ?? ''),
    title: String(title?.title ?? ''),
  }));
  if (!titles.length) titles.push({ id: 'novice', title: DEFAULT_PROFILE_TITLE });
  return titles;
};

// Правки профиля: имя, аватар из списка, титул и выбранная косметика героев (варианты проверяет API по паку).
export const applyPlayerPatch = (profile, patch = {}, options = {}) => {
  const next = { ...profile };

  if (patch.name !== undefined) {
    if (typeof patch.name !== 'string') throw new Error('имя должно быть строкой');
    const name = patch.name.trim().slice(0, 24);
    if (!name) throw new Error('имя не может быть пустым');
    next.name = name;
  }

  if (patch.avatar !== undefined) {
    const allowed = Array.isArray(options.allowedAvatars)
      ? options.allowedAvatars
      : [DEFAULT_PROFILE_AVATAR, ...PROFILE_AVATAR_ICONS];
    if (typeof patch.avatar !== 'string' || !allowed.includes(patch.avatar)) {
      throw new Error('неизвестный аватар');
    }
    next.avatar = patch.avatar;
  }

  if (patch.titleId !== undefined) {
    if (typeof patch.titleId !== 'string') throw new Error('титул должен быть строкой');
    if (!profileTitles(profile).some(title => title.id === patch.titleId)) {
      throw new Error('неизвестный титул');
    }
    next.titleId = patch.titleId;
  }

  if (patch.heroCosmetics !== undefined) {
    if (
      !patch.heroCosmetics ||
      typeof patch.heroCosmetics !== 'object' ||
      Array.isArray(patch.heroCosmetics)
    ) {
      throw new Error('настройки героев должны быть объектом');
    }
    for (const [category, byHero] of Object.entries(patch.heroCosmetics)) {
      if (!HERO_COSMETIC_CATEGORIES.includes(category)) {
        throw new Error(`неизвестный раздел настроек героя: ${category}`);
      }
      if (!byHero || typeof byHero !== 'object' || Array.isArray(byHero)) {
        throw new Error(`раздел "${category}" должен быть объектом`);
      }
      for (const [heroId, optionId] of Object.entries(byHero)) {
        if (typeof optionId !== 'string' || !optionId.trim()) {
          throw new Error(`герой "${heroId}": не указан вариант`);
        }
      }
    }
    next.heroCosmetics = mergeHeroCosmetics(profile.heroCosmetics, patch.heroCosmetics);
  }

  return next;
};

export const updatePlayerProfile = (patch, options) => {
  const next = applyPlayerPatch(playerProfile, patch, options);
  playerProfile.name = next.name;
  playerProfile.avatar = next.avatar;
  playerProfile.titleId = next.titleId;
  playerProfile.heroCosmetics = next.heroCosmetics;
  return playerProfile;
};

export default playerProfile;
