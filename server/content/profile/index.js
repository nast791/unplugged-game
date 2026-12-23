import { PROFILE_AVATAR_ICONS } from '#shared/constants/ui.js';

// Профиль игрока на сервере: пока игрок один и данные лежат в памяти процесса, как и партии.
// stats — сырые накопленные метрики, achievements — только факт выполнения и дата; прогресс
// достижений считается из stats в server/achievements.js.
export const playerProfile = {
  id: 'player-1',
  name: 'Элисиф',
  avatar: 'lucide:cat',
  email: 'elisif@unplugged.game',
  currency: 12500,
  createdAt: '2026-09-01T12:00:00.000Z',
  titles: [
    { id: 'triumphant', title: 'Триумфатор' },
    { id: 'elementalist', title: 'Повелитель стихий' },
  ],
  stats: {
    matchesPlayed: 4,
    wins: 2,
    duelsPlayed: 0,
    teamGamesPlayed: 0,
    damageDealt: 340,
    terrainCellsCreated: 25,
    perfectWins: 1,
    winsWithAllCardTypes: 0,
    campaignChaptersCompleted: 1,
    heroesBought: 1,
  },
  battleBadges: [],
  achievements: {
    'shop-hero': { completed: true, completedAt: '2026-12-21T19:05:00.000Z' },
    'campaign-chapter-1': { completed: true, completedAt: '2026-12-18T15:20:00.000Z' },
  },
};

// Правки профиля: наружу уходят только имя и аватар из списка.
export const applyPlayerPatch = (profile, patch = {}) => {
  const next = { ...profile };

  if (patch.name !== undefined) {
    if (typeof patch.name !== 'string') throw new Error('имя должно быть строкой');
    const name = patch.name.trim().slice(0, 24);
    if (!name) throw new Error('имя не может быть пустым');
    next.name = name;
  }

  if (patch.avatar !== undefined) {
    if (typeof patch.avatar !== 'string' || !PROFILE_AVATAR_ICONS.includes(patch.avatar)) {
      throw new Error('неизвестный аватар');
    }
    next.avatar = patch.avatar;
  }

  return next;
};

export const updatePlayerProfile = patch => {
  const next = applyPlayerPatch(playerProfile, patch);
  playerProfile.name = next.name;
  playerProfile.avatar = next.avatar;
  return playerProfile;
};

export default playerProfile;
