import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  achievements,
  achievementById,
  achievementImageFiles,
} from '../../../server/content/achievements/index.js';
import {
  applyPlayerPatch,
  playerProfile,
} from '../../../server/content/profile/index.js';
import {
  PROFILE_STAT_KEYS,
  achievementProgress,
  applyMatchResults,
  matchBattleBadges,
  matchHeroStats,
  matchStatDeltas,
  profileStatsOf,
  recordCompletedMatch,
} from '../../../server/achievements.js';
import {
  buildAchievementCatalog,
  buildProfile,
  buildProfileAchievements,
  profileHeroAvatars,
} from '../../../server/builders.js';
import { heroes } from '../../../server/content/index.js';
import { BADGES } from '#shared/helpers/badges.js';
import {
  DEFAULT_CAMPAIGN_LABEL,
  DEFAULT_PROFILE_AVATAR,
  DEFAULT_PROFILE_TITLE,
} from '#shared/constants/ui.js';
import { createState } from '../../fixtures/state.js';

const profileStates = playerProfile.achievements;

const zeroProfile = () => ({
  ...structuredClone(playerProfile),
  stats: Object.fromEntries(PROFILE_STAT_KEYS.map(key => [key, 0])),
  heroStats: {},
  achievements: {},
});

const seatsOf = controls =>
  controls.map((control, index) => ({
    playerId: String(index),
    control,
    stats: {},
  }));

const fakeAchievement = (overrides = {}) => ({
  id: 'base',
  title: 'База',
  description: 'Проверочное достижение',
  image: 'test.svg',
  progress: { stat: 'damageDealt', target: 1 },
  showCounter: false,
  reward: { currency: 0, title: null },
  requires: null,
  ...overrides,
});

const match = ({ winner = '0', players, format = 'ffa' } = {}) => ({
  finished: true,
  winner,
  format,
  players: players ?? [
    {
      playerId: '0',
      control: 'human',
      stats: {
        damageDealt: 0,
        damageTaken: 0,
        cardsPlayedAttack: 0,
        cardsPlayedDefense: 0,
        cardsPlayedHybrid: 0,
        cardsPlayedEffect: 0,
      },
      terrainsCreated: {},
    },
  ],
});

describe('каталог достижений', () => {
  it('у каждого достижения есть прогресс по метрике, награда, картинка и условие', () => {
    const ids = achievements.map(achievement => achievement.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const achievement of achievements) {
      expect(achievement.title.trim(), achievement.id).not.toBe('');
      expect(achievement.description.trim(), achievement.id).not.toBe('');
      expect(achievement.image, achievement.id).toMatch(/^[a-z0-9-]+\.(svg|webp|png)$/);
      expect(
        existsSync(`server/content/achievements/images/${achievement.image}`),
        achievement.image,
      ).toBe(true);
      expect(PROFILE_STAT_KEYS, achievement.id).toContain(achievement.progress.stat);
      expect(achievement.progress.target, achievement.id).toBeGreaterThan(0);
      expect(typeof achievement.showCounter, achievement.id).toBe('boolean');
      expect(achievement.reward.currency, achievement.id).toBeGreaterThan(0);
      expect(
        achievement.requires === null || Boolean(achievementById(achievement.requires)),
        achievement.id,
      ).toBe(true);
    }
  });

  it('в папке картинок нет файлов, которых не объявил каталог', () => {
    const declared = achievementImageFiles();
    const extra = readdirSync('server/content/achievements/images').filter(
      file => !declared.has(file),
    );
    expect(extra).toEqual([]);
  });

  it('каталог отдаёт адрес картинки, но не отдаёт внутренние поля прогресса', () => {
    const items = buildAchievementCatalog().items;
    expect(items).toHaveLength(achievements.length);

    for (const source of achievements) {
      const item = items.find(entry => entry.id === source.id);
      expect(item).toBeTruthy();
      expect(item.image).toBe(`/api/content/achievements/images/${source.image}`);
      expect(item).not.toHaveProperty('file');
      expect(item).not.toHaveProperty('progress');
      expect(item).not.toHaveProperty('showCounter');
      expect(item).not.toHaveProperty('status');
      expect(item.counter).toEqual(
        source.showCounter ? { target: source.progress.target } : null,
      );
      expect(item.reward).toEqual(source.reward);
    }
  });
});

describe('профиль игрока: контент', () => {
  it('у игрока есть поля профиля, сырая статистика и только отметки выполнения', () => {
    expect(playerProfile.name.trim()).not.toBe('');
    expect(playerProfile.avatar).toBe(DEFAULT_PROFILE_AVATAR);
    expect(existsSync(`public${DEFAULT_PROFILE_AVATAR}`)).toBe(true);
    expect(playerProfile.heroStats).toEqual({});
    expect(playerProfile.achievements).toEqual({});
    expect(playerProfile.email).toContain('@');
    expect(Array.isArray(playerProfile.titles)).toBe(true);
    expect(profileStatsOf(playerProfile)).toEqual(
      Object.fromEntries(PROFILE_STAT_KEYS.map(key => [key, expect.any(Number)])),
    );

    for (const [id, state] of Object.entries(profileStates)) {
      expect(achievementById(id), id).not.toBeNull();
      expect(state, id).toEqual({
        completed: true,
        completedAt: expect.stringMatching(
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
        ),
      });
      expect(state, id).not.toHaveProperty('progress');
    }
  });

  it('профиль отдаёт поля, статистику и сводку достижений', () => {
    const payload = buildProfile();
    const completed = Object.values(profileStates).filter(state => state.completed).length;

    expect(payload).toMatchObject({
      id: playerProfile.id,
      name: playerProfile.name,
      avatar: playerProfile.avatar,
      email: playerProfile.email,
      stats: profileStatsOf(playerProfile),
    });
    expect(payload.titles).toEqual([{ id: 'novice', title: DEFAULT_PROFILE_TITLE }]);
    expect(payload.titleId).toBe('novice');
    expect(payload.campaign).toEqual({ label: DEFAULT_CAMPAIGN_LABEL });
    expect(payload.favoriteHero).toEqual({
      id: 'dorothy',
      name: expect.any(String),
      image: expect.stringContaining('/api/content/heroes/'),
      matches: 0,
      wins: 0,
    });
    expect(payload.favoriteHero.image).toContain('avatar-dorothy.webp');
    expect(payload.heroStats).toEqual([]);
    expect(payload.heroes).toEqual({
      opened: expect.any(Number),
      total: expect.any(Number),
      openedIds: expect.any(Array),
    });
    expect(payload.heroes.opened).toBe(payload.heroes.total);
    expect(payload.heroes.total).toBeGreaterThan(0);
    expect(payload.heroes.openedIds).toHaveLength(payload.heroes.opened);
    expect(payload.heroes.openedIds.every(id => Object.hasOwn(heroes, id))).toBe(true);
    expect(payload.achievements).toEqual({
      total: achievements.length,
      completed,
      incomplete: achievements.length - completed,
    });
  });

  it('подпись кампании приходит из профиля как есть', () => {
    const payload = buildProfile({ ...playerProfile, campaign: { label: 'Акт III завершён' } });
    expect(payload.campaign).toEqual({ label: 'Акт III завершён' });
  });

  it('любимый герой — самый игранный, без партий — Дороти', () => {
    const empty = buildProfile({ ...playerProfile, heroStats: {} });
    expect(empty.favoriteHero).toMatchObject({ id: 'dorothy', matches: 0, wins: 0 });

    const played = buildProfile({
      ...playerProfile,
      heroStats: {
        dorothy: { matches: 1, wins: 1 },
        anubis: { matches: 3, wins: 1 },
      },
    });
    expect(played.favoriteHero).toMatchObject({
      id: 'anubis',
      matches: 3,
      wins: 1,
    });
  });

  it('список героев профиля идёт от любимого к остальным и берёт выбранный аватар', () => {
    const payload = buildProfile({
      ...playerProfile,
      heroCosmetics: { avatars: { anubis: 'scarab' }, cardBacks: {} },
      heroStats: {
        dorothy: { matches: 2, wins: 2 },
        anubis: { matches: 3, wins: 1 },
        eva: { matches: 0, wins: 0 },
      },
    });

    expect(payload.heroStats).toEqual([
      {
        id: 'anubis',
        name: 'Анубис',
        image: expect.stringContaining('avatar-anubis-2.webp'),
        matches: 3,
        wins: 1,
      },
      {
        id: 'dorothy',
        name: 'Дороти',
        image: expect.stringContaining('avatar-dorothy.webp'),
        matches: 2,
        wins: 2,
      },
    ]);
  });

  it('выбор косметики героев копится в профиле', () => {
    const base = {
      ...playerProfile,
      heroCosmetics: { avatars: {}, cardBacks: {} },
    };
    const next = applyPlayerPatch(base, {
      heroCosmetics: {
        avatars: { anubis: 'default' },
        cardBacks: { dorothy: 'shop' },
      },
    });

    expect(next.heroCosmetics).toEqual({
      avatars: { anubis: 'default' },
      cardBacks: { dorothy: 'shop' },
    });

    const merged = applyPlayerPatch(next, {
      heroCosmetics: { avatars: { anubis: 'reward' } },
    });
    expect(merged.heroCosmetics).toEqual({
      avatars: { anubis: 'reward' },
      cardBacks: { dorothy: 'shop' },
    });
    expect(base.heroCosmetics).toEqual({ avatars: {}, cardBacks: {} });
  });

  it('неизвестный раздел косметики и пустой вариант отклоняются', () => {
    const base = { ...playerProfile, heroCosmetics: { avatars: {}, cardBacks: {} } };

    expect(() =>
      applyPlayerPatch(base, { heroCosmetics: { finishers: { anubis: 'default' } } }),
    ).toThrow();
    expect(() =>
      applyPlayerPatch(base, { heroCosmetics: { avatars: { anubis: '' } } }),
    ).toThrow();
    expect(buildProfile(base).heroCosmetics).toEqual({ avatars: {}, cardBacks: {} });
  });

  it('правка принимает имя и допустимый аватар', () => {
    const base = { ...playerProfile, achievements: { ...profileStates } };
    const next = applyPlayerPatch(base, { name: '  Длинное имя игрока  ', avatar: 'lucide:flame' });

    expect(next.name).toBe('Длинное имя игрока');
    expect(next.avatar).toBe('lucide:flame');
    expect(next.email).toBe(base.email);
    expect(base.name).toBe(playerProfile.name);
    expect(applyPlayerPatch(base, { avatar: DEFAULT_PROFILE_AVATAR }).avatar).toBe(
      DEFAULT_PROFILE_AVATAR,
    );
  });

  it('пустое имя, нестроковое имя и чужой аватар отклоняются', () => {
    const base = { ...playerProfile, achievements: { ...profileStates } };

    expect(() => applyPlayerPatch(base, { name: '   ' })).toThrow();
    expect(() => applyPlayerPatch(base, { name: 42 })).toThrow();
    expect(() => applyPlayerPatch(base, { avatar: 'lucide:not-from-list' })).toThrow();
    expect(() => applyPlayerPatch(base, { avatar: '' })).toThrow();
    expect(applyPlayerPatch(base, { email: 'other@example.com' })).toEqual(base);
  });

  it('титул проверяется по доступным, аватары героев и помощников — по переданному списку', () => {
    const base = { ...playerProfile, achievements: { ...profileStates } };
    const heroAvatar = profileHeroAvatars()[0];

    expect(heroAvatar).toBeTruthy();
    expect(profileHeroAvatars().filter(avatar => avatar.heroId === 'anubis')).toHaveLength(
      (heroes.anubis.cosmetics?.avatars ?? []).length +
        1 +
        (heroes.anubis.assistants ?? []).length,
    );
    const amat = heroes.anubis.assistants.find(fighter => fighter.id === 'amat');
    expect(
      profileHeroAvatars().some(avatar => avatar.image?.includes(`/anubis/images/${amat.image}`)),
    ).toBe(true);
    expect(applyPlayerPatch(base, { titleId: 'novice' }).titleId).toBe('novice');
    expect(() => applyPlayerPatch(base, { titleId: 'unknown' })).toThrow();
    expect(
      applyPlayerPatch(base, { avatar: heroAvatar.image }, { allowedAvatars: [heroAvatar.image] })
        .avatar,
    ).toBe(heroAvatar.image);
    expect(() => applyPlayerPatch(base, { avatar: heroAvatar.image })).toThrow();
  });
});

describe('достижения игрока: прогресс и серверная фильтрация', () => {
  it('прогресс считается из статистики и ограничен порогом', () => {
    const rule = { progress: { stat: 'damageDealt', target: 500 } };

    expect(achievementProgress({ damageDealt: 340 }, rule)).toEqual({
      current: 340,
      target: 500,
    });
    expect(achievementProgress({ damageDealt: 800 }, rule)).toEqual({
      current: 500,
      target: 500,
    });
  });

  it('all/completed/incomplete дают согласованные списки и счётчики', () => {
    const expectedCompleted = Object.values(profileStates).filter(state => state.completed).length;
    const all = buildProfileAchievements('all');
    const completed = buildProfileAchievements('completed');
    const incomplete = buildProfileAchievements('incomplete');

    expect(all.filter).toBe('all');
    expect(all.items).toHaveLength(achievements.length);
    expect(all.counts).toEqual({
      total: achievements.length,
      completed: expectedCompleted,
      incomplete: achievements.length - expectedCompleted,
    });

    expect(completed.counts).toEqual(all.counts);
    expect(incomplete.counts).toEqual(all.counts);
    expect(completed.items).toHaveLength(expectedCompleted);
    expect(completed.items.every(item => item.status === 'completed')).toBe(true);
    expect(incomplete.items.every(item => item.status === 'incomplete')).toBe(true);
    expect(completed.items.length + incomplete.items.length).toBe(all.items.length);
  });

  it('выполненные идут сверху от новых к старым, невыполненные — ниже', () => {
    const catalog = [
      fakeAchievement({ id: 'open' }),
      fakeAchievement({ id: 'old' }),
      fakeAchievement({ id: 'fresh' }),
      fakeAchievement({ id: 'another' }),
    ];
    const profile = zeroProfile();
    profile.achievements = {
      old: { completed: true, completedAt: '2026-12-18T10:00:00.000Z' },
      fresh: { completed: true, completedAt: '2026-12-21T20:00:00.000Z' },
      another: { completed: true, completedAt: '2026-12-20T09:00:00.000Z' },
    };

    expect(
      buildProfileAchievements('all', profile, catalog).items.map(item => item.id),
    ).toEqual(['fresh', 'another', 'old', 'open']);
    expect(
      buildProfileAchievements('completed', profile, catalog).items.map(item => item.id),
    ).toEqual(['fresh', 'another', 'old']);
    expect(
      buildProfileAchievements('incomplete', profile, catalog).items.map(item => item.id),
    ).toEqual(['open']);
  });

  it('неизвестный фильтр — ошибка, а не молчаливый all', () => {
    expect(() => buildProfileAchievements('unknown')).toThrow(/фильтр/);
  });

  it('счётчик в списке считается из статистики, а не хранится в профиле', () => {
    const stats = profileStatsOf(playerProfile);
    const items = buildProfileAchievements('all').items;

    for (const achievement of achievements) {
      const item = items.find(entry => entry.id === achievement.id);
      const expected = achievement.showCounter
        ? {
            current: Math.min(
              Number(stats[achievement.progress.stat]) || 0,
              achievement.progress.target,
            ),
            target: achievement.progress.target,
          }
        : null;
      expect(item.counter, achievement.id).toEqual(expected);
      expect(item).not.toHaveProperty('progress');
    }
  });

  it('выполненное показывает дату, а незавершённое — нет', () => {
    const items = buildProfileAchievements('all').items;

    for (const achievement of achievements) {
      const item = items.find(entry => entry.id === achievement.id);
      const stored = profileStates[achievement.id];

      expect(item.status).toBe(stored?.completed ? 'completed' : 'incomplete');
      expect(item.completedAt).toBe(stored?.completed ? stored.completedAt : null);
    }
  });

  it('зависимое достижение скрыто, пока предыдущее не выполнено', () => {
    const catalog = [
      fakeAchievement({ id: 'base' }),
      fakeAchievement({ id: 'child', requires: 'base' }),
    ];
    const profile = zeroProfile();

    const hidden = buildProfileAchievements('all', profile, catalog);
    expect(hidden.items.map(item => item.id)).toEqual(['base']);
    expect(hidden.counts.total).toBe(1);

    profile.achievements = { base: { completed: true, completedAt: '2026-12-21' } };
    const shown = buildProfileAchievements('all', profile, catalog);
    expect(shown.items.map(item => item.id)).toEqual(['base', 'child']);
  });
});

describe('статистика игрока по партиям', () => {
  it('суммирует человеческие места и не считает места компьютера', () => {
    const deltas = matchStatDeltas(
      match({
        winner: '0',
        players: [
          {
            playerId: '0',
            control: 'human',
            stats: {
              damageDealt: 100,
              damageTaken: 0,
              cardsPlayedAttack: 1,
              cardsPlayedDefense: 1,
              cardsPlayedHybrid: 1,
              cardsPlayedEffect: 1,
            },
            terrainsCreated: { lava: 2, ice: 3 },
          },
          {
            playerId: '1',
            control: 'ai',
            stats: {
              damageDealt: 999,
              damageTaken: 9,
              cardsPlayedAttack: 5,
            },
            terrainsCreated: { lava: 10 },
          },
          {
            playerId: '2',
            control: 'human',
            stats: {
              damageDealt: 50,
              damageTaken: 3,
              cardsPlayedAttack: 2,
            },
            terrainsCreated: { ice: 4 },
          },
        ],
      }),
    );

    expect(deltas).toEqual({
      matchesPlayed: 1,
      wins: 1,
      duelsPlayed: 0,
      teamGamesPlayed: 0,
      damageDealt: 150,
      terrainCellsCreated: 9,
      perfectWins: 1,
      winsWithAllCardTypes: 1,
      campaignChaptersCompleted: 0,
      heroesBought: 0,
    });
    expect(
      matchStatDeltas({ ...match({ winner: '0' }), finished: false }),
    ).toMatchObject({ matchesPlayed: 0, wins: 0, damageDealt: 0 });
  });

  it('поражение человеку не засчитывает победу', () => {
    const deltas = matchStatDeltas(
      match({
        winner: '1',
        players: [
          {
            playerId: '0',
            control: 'human',
            stats: { damageDealt: 40, damageTaken: 4 },
            terrainsCreated: { lava: 1 },
          },
          {
            playerId: '1',
            control: 'ai',
            stats: {
              damageDealt: 50,
              damageTaken: 0,
              cardsPlayedAttack: 1,
              cardsPlayedDefense: 1,
              cardsPlayedHybrid: 1,
              cardsPlayedEffect: 1,
            },
            terrainsCreated: { ice: 9 },
          },
        ],
      }),
    );

    expect(deltas).toMatchObject({
      matchesPlayed: 1,
      wins: 0,
      duelsPlayed: 1,
      damageDealt: 40,
      terrainCellsCreated: 1,
      perfectWins: 0,
      winsWithAllCardTypes: 0,
    });
  });

  it('статистика героев считает человеческие места и победы стороны', () => {
    const ffa = match({
      winner: '1',
      players: [
        { playerId: '0', control: 'human', heroId: 'dorothy', stats: {} },
        { playerId: '1', control: 'human', heroId: 'anubis', stats: {} },
      ],
    });
    expect(matchHeroStats(ffa)).toEqual({
      dorothy: { matches: 1, wins: 0 },
      anubis: { matches: 1, wins: 1 },
    });
    expect(matchStatDeltas(ffa).wins).toBe(1);

    const team = match({
      format: 'teams_2v2',
      winner: '1',
      players: [
        { playerId: '0', control: 'human', heroId: 'dorothy', team: 'A', stats: {} },
        { playerId: '1', control: 'ai', heroId: 'anubis', team: 'B', stats: {} },
        { playerId: '2', control: 'human', heroId: 'snow-queen', team: 'B', stats: {} },
        { playerId: '3', control: 'ai', heroId: 'ifrit', team: 'A', stats: {} },
      ],
    });
    expect(matchHeroStats(team)).toEqual({
      dorothy: { matches: 1, wins: 0 },
      'snow-queen': { matches: 1, wins: 1 },
    });
    expect(matchStatDeltas(team).wins).toBe(1);
    expect(applyMatchResults(zeroProfile(), team).heroStats).toEqual({
      dorothy: { matches: 1, wins: 0 },
      'snow-queen': { matches: 1, wins: 1 },
    });
  });

  it('счётчик дуэлей считает любые партии на двоих, а не только с ботом', () => {
    expect(
      matchStatDeltas(match({ winner: '0', players: seatsOf(['human', 'human']) })).duelsPlayed,
    ).toBe(1);
    expect(
      matchStatDeltas(match({ winner: '0', players: seatsOf(['human', 'ai']) })).duelsPlayed,
    ).toBe(1);
    expect(
      matchStatDeltas(match({ winner: '0', players: seatsOf(['human', 'ai', 'ai', 'ai']) }))
        .duelsPlayed,
    ).toBe(0);
  });

  it('счётчик командных игр считает только законченные партии 2 на 2', () => {
    const four = seatsOf(['human', 'ai', 'human', 'ai']);

    expect(
      matchStatDeltas(match({ format: 'teams_2v2', players: four })).teamGamesPlayed,
    ).toBe(1);
    expect(matchStatDeltas(match({ format: 'ffa', players: four })).teamGamesPlayed).toBe(0);
    expect(
      matchStatDeltas(match({ format: 'ffa', players: seatsOf(['human', 'ai']) }))
        .teamGamesPlayed,
    ).toBe(0);
  });

  it('порог статистики закрывает достижение, отметка хранит только факт и дату', () => {
    const profile = zeroProfile();
    const updated = applyMatchResults(
      profile,
      match({
        winner: '0',
        players: [
          {
            playerId: '0',
            control: 'human',
            stats: {
              damageDealt: 600,
              damageTaken: 0,
              cardsPlayedAttack: 1,
              cardsPlayedDefense: 1,
              cardsPlayedHybrid: 1,
              cardsPlayedEffect: 1,
            },
            terrainsCreated: { lava: 30 },
          },
        ],
      }),
      '2026-12-24',
    );

    for (const achievement of achievements) {
      if (
        achievement.progress.stat === 'campaignChaptersCompleted' ||
        achievement.progress.stat === 'duelsPlayed' ||
        achievement.progress.stat === 'teamGamesPlayed' ||
        achievement.progress.stat === 'heroesBought' ||
        achievement.progress.stat === 'battleHeroAchievements'
      ) {
        continue;
      }
      expect(updated.achievements[achievement.id], achievement.id).toEqual({
        completed: true,
        completedAt: '2026-12-24',
      });
      expect(updated.achievements[achievement.id]).not.toHaveProperty('progress');
    }
    expect(updated.achievements['campaign-chapter-1']).toBeUndefined();
    expect(updated.achievements['duel-veteran']).toBeUndefined();
    expect(updated.achievements['team-veteran']).toBeUndefined();
    expect(updated.achievements['shop-hero']).toBeUndefined();
    expect(updated.achievements['arena-star']).toBeUndefined();
  });

  it('пятисотая дуэль закрывает достижение', () => {
    const profile = zeroProfile();
    profile.stats.duelsPlayed = 499;
    const updated = applyMatchResults(
      profile,
      match({
        winner: '0',
        players: [
          { playerId: '0', control: 'human', stats: {} },
          { playerId: '1', control: 'ai', stats: {} },
        ],
      }),
      '2026-12-25',
    );

    expect(updated.stats.duelsPlayed).toBe(500);
    expect(updated.achievements['duel-veteran']).toEqual({
      completed: true,
      completedAt: '2026-12-25',
    });
  });

  it('сто пятидесятая командная игра закрывает достижение', () => {
    const profile = zeroProfile();
    profile.stats.teamGamesPlayed = 149;
    const updated = applyMatchResults(
      profile,
      match({
        format: 'teams_2v2',
        winner: '0',
        players: seatsOf(['human', 'ai', 'human', 'ai']),
      }),
      '2026-12-26',
    );

    expect(updated.stats.teamGamesPlayed).toBe(150);
    expect(updated.achievements['team-veteran']).toEqual({
      completed: true,
      completedAt: '2026-12-26',
    });
  });

  it('счётчик боевых достижений берёт уникальные бейджи только человеческих мест', () => {
    const results = match({
      winner: '0',
      players: [
        { playerId: '0', control: 'human', stats: { damageTaken: 0 } },
        { playerId: '1', control: 'ai', stats: { damageTaken: 0, damageDealt: 30 } },
      ],
    });
    const earned = matchBattleBadges(results);

    expect(earned).toContain('unscathed_win');
    expect(new Set(earned).size).toBe(earned.length);
    expect(earned).not.toContain('punisher');

    const profile = zeroProfile();
    profile.battleBadges = [...earned, ...earned, 'unknown'];
    expect(profileStatsOf(profile).battleHeroAchievements).toBe(earned.length);
  });

  it('35-й уникальный боевой бейдж закрывает достижение', () => {
    const results = match({
      winner: '0',
      players: [{ playerId: '0', control: 'human', stats: {} }],
    });
    const earned = matchBattleBadges(results);
    const profile = zeroProfile();
    const others = BADGES.map(badge => badge.id).filter(id => !earned.includes(id));
    profile.battleBadges = others.slice(0, 35 - earned.length);

    expect(earned.length).toBeGreaterThan(0);
    const updated = applyMatchResults(profile, results, '2026-12-27');

    expect(profileStatsOf(updated).battleHeroAchievements).toBe(35);
    expect(updated.achievements['arena-star']).toEqual({
      completed: true,
      completedAt: '2026-12-27',
    });
  });

  it('зависимость не даёт закрыть достижение раньше условия', () => {
    const catalog = [
      fakeAchievement({ id: 'base', progress: { stat: 'perfectWins', target: 1 } }),
      fakeAchievement({
        id: 'child',
        requires: 'base',
        progress: { stat: 'winsWithAllCardTypes', target: 1 },
      }),
    ];
    const profile = zeroProfile();
    const withCards = applyMatchResults(
      profile,
      match({
        winner: '0',
        players: [
          {
            playerId: '0',
            control: 'human',
            stats: {
              damageTaken: 2,
              cardsPlayedAttack: 1,
              cardsPlayedDefense: 1,
              cardsPlayedHybrid: 1,
              cardsPlayedEffect: 1,
            },
          },
        ],
      }),
      '2026-12-22',
      catalog,
    );

    expect(withCards.stats.winsWithAllCardTypes).toBe(1);
    expect(withCards.achievements.base).toBeUndefined();
    expect(withCards.achievements.child).toBeUndefined();

    const withPerfect = applyMatchResults(
      withCards,
      match({ winner: '0' }),
      '2026-12-23',
      catalog,
    );

    expect(withPerfect.achievements.base).toEqual({
      completed: true,
      completedAt: '2026-12-23',
    });
    expect(withPerfect.achievements.child).toEqual({
      completed: true,
      completedAt: '2026-12-23',
    });
  });

  it('финал партии записывается один раз', () => {
    const profile = zeroProfile();
    const running = createState();
    const finished = createState({ phase: 'gameEnd', winner: '0' });
    finished.players[1].fighters[0].currentHp = 0;
    finished.players[0].stats = { damageDealt: 25, damageTaken: 0 };

    expect(recordCompletedMatch(running, running, profile)).toBeNull();
    const recorded = recordCompletedMatch(running, finished, profile);

    expect(recorded).toBe(profile);
    expect(profile.stats.damageDealt).toBe(25);
    expect(profile.stats.matchesPlayed).toBe(1);
    expect(profile.heroStats.alpha).toEqual({ matches: 1, wins: 1 });
    expect(recordCompletedMatch(finished, finished, profile)).toBeNull();
    expect(profile.stats.matchesPlayed).toBe(1);
  });
});
