import { describe, expect, it } from 'vitest';
import { DEFAULT_CAMPAIGN_LABEL } from '#shared/constants/ui.js';
import { profileFromServer } from '~/composables/profile/useProfile.js';

describe('профиль: поля с сервера', () => {
  it('переносит статистику, достижения и числа любимого героя', () => {
    const profile = profileFromServer({
      name: 'Элисиф',
      titles: [{ id: 'novice', title: 'Новичок' }],
      titleId: 'novice',
      stats: { matchesPlayed: 4, wins: 2 },
      achievements: { total: 5, completed: 2, incomplete: 3 },
      campaign: { label: 'Акт III завершён' },
      heroes: { opened: 2, total: 3, openedIds: ['dorothy', 'anubis'] },
      heroStats: [
        {
          id: 'anubis',
          name: 'Анубис',
          image: '/api/content/heroes/anubis/images/avatar-anubis-scarab.webp',
          matches: 3,
          wins: 1,
        },
      ],
      favoriteHero: {
        id: 'dorothy',
        name: 'Дороти',
        image: '/api/content/heroes/dorothy/images/avatar-dorothy-hex.webp',
        matches: 4,
        wins: 2,
      },
    });

    expect(profile.titles).toEqual([{ id: 'novice', title: 'Новичок' }]);
    expect(profile.titleId).toBe('novice');
    expect(profile.stats).toEqual({ matchesPlayed: 4, wins: 2 });
    expect(profile.achievements).toEqual({ total: 5, completed: 2, incomplete: 3 });
    expect(profile.campaign).toEqual({ label: 'Акт III завершён' });
    expect(profile.heroes).toEqual({
      opened: 2,
      total: 3,
      openedIds: ['dorothy', 'anubis'],
    });
    expect(profile.heroStats).toEqual([
      {
        id: 'anubis',
        name: 'Анубис',
        image: '/api/content/heroes/anubis/images/avatar-anubis-scarab.webp',
        matches: 3,
        wins: 1,
      },
    ]);
    expect(profile.favoriteHero).toEqual({
      id: 'dorothy',
      name: 'Дороти',
      image: '/api/content/heroes/dorothy/images/avatar-dorothy-hex.webp',
      matches: 4,
      wins: 2,
    });

    expect(profileFromServer({}).campaign).toEqual({ label: DEFAULT_CAMPAIGN_LABEL });
    expect(profileFromServer({}).heroes.openedIds).toEqual([]);
    expect(profileFromServer({}).titleId).toBe('');
    expect(profileFromServer({}).heroStats).toEqual([]);
  });
});
