import { BADGES, badgeGroups } from '#shared/helpers/badges.js';
import { matchResults } from '#shared/helpers/results.js';
import { achievements } from './content/achievements/index.js';
import { playerProfile } from './content/profile/index.js';

const STORED_STAT_KEYS = [
  'matchesPlayed',
  'wins',
  'duelsPlayed',
  'teamGamesPlayed',
  'damageDealt',
  'terrainCellsCreated',
  'perfectWins',
  'winsWithAllCardTypes',
  'campaignChaptersCompleted',
  'heroesBought',
];

const DERIVED_STAT_KEYS = ['battleHeroAchievements'];

export const PROFILE_STAT_KEYS = [...STORED_STAT_KEYS, ...DERIVED_STAT_KEYS];

const count = value => Number(value) || 0;
const isHuman = entry => String(entry?.control ?? 'human') === 'human';
const sum = (items, getValue) => items.reduce((total, item) => total + count(getValue(item)), 0);
const mapTotal = map => sum(Object.values(map ?? {}), value => value);
const now = () => new Date().toISOString();
const BADGE_IDS = new Set(BADGES.map(badge => badge.id));
const badgeIdsOf = ids =>
  [...new Set((ids ?? []).map(String).filter(id => BADGE_IDS.has(id)))];
const winnerEntryOf = results =>
  (results?.players ?? []).find(
    entry => String(entry?.playerId) === String(results?.winner),
  ) ?? null;

export const profileStatsOf = profile => ({
  ...Object.fromEntries(STORED_STAT_KEYS.map(key => [key, count(profile?.stats?.[key])])),
  battleHeroAchievements: badgeIdsOf(profile?.battleBadges).length,
});

// Зависимое достижение не показываем, пока не выполнено то, на которое оно ссылается.
export const isAchievementVisible = (profile, achievement) =>
  !achievement?.requires ||
  profile?.achievements?.[achievement.requires]?.completed === true;

// Прирост статистики одного законченного матча; считаются только человеческие места.
export const matchStatDeltas = results => {
  const empty = Object.fromEntries(STORED_STAT_KEYS.map(key => [key, 0]));
  if (results?.finished !== true) return empty;

  const humans = (results.players ?? []).filter(isHuman);
  if (!humans.length) return empty;

  const winner = winnerEntryOf(results);
  const teamGame = results.format === 'teams_2v2';
  const winningTeam = teamGame ? winner?.team : null;
  const winningHuman = teamGame
    ? (results.players ?? []).find(
        entry =>
          isHuman(entry) &&
          winningTeam != null &&
          String(entry.team ?? '') === String(winningTeam),
      ) ?? null
    : isHuman(winner)
      ? winner
      : null;
  const winnerHuman = Boolean(winningHuman);
  const winnerStats = winningHuman?.stats ?? {};
  const cardTypes = [
    'cardsPlayedAttack',
    'cardsPlayedDefense',
    'cardsPlayedHybrid',
    'cardsPlayedEffect',
  ];

  return {
    matchesPlayed: 1,
    wins: winnerHuman ? 1 : 0,
    duelsPlayed: (results.players ?? []).length === 2 ? 1 : 0,
    teamGamesPlayed: results.format === 'teams_2v2' ? 1 : 0,
    damageDealt: sum(humans, entry => entry?.stats?.damageDealt),
    terrainCellsCreated: sum(humans, entry => mapTotal(entry?.terrainsCreated)),
    perfectWins: winnerHuman && count(winnerStats.damageTaken) === 0 ? 1 : 0,
    winsWithAllCardTypes:
      winnerHuman && cardTypes.every(key => count(winnerStats[key]) > 0) ? 1 : 0,
    campaignChaptersCompleted: 0,
    heroesBought: 0,
  };
};

// Партии и победы по героям: человеческие места одной партии складываются в счётчик каждого героя.
export const matchHeroStats = results => {
  if (results?.finished !== true) return {};
  const winner = winnerEntryOf(results);
  const teamGame = results.format === 'teams_2v2';
  const winningTeam = teamGame ? String(winner?.team ?? '') : '';
  const out = {};

  for (const entry of results.players ?? []) {
    if (!isHuman(entry)) continue;
    const heroId = String(entry.heroId ?? '').trim();
    if (!heroId) continue;
    const won = teamGame
      ? Boolean(winningTeam) && String(entry.team ?? '') === winningTeam
      : String(entry.playerId) === String(results.winner);
    const row = out[heroId] ?? { matches: 0, wins: 0 };
    out[heroId] = {
      matches: row.matches + 1,
      wins: row.wins + (won ? 1 : 0),
    };
  }

  return out;
};

// Уникальные боевые бейджи человеческих мест за партию: все, а не только показанные в итогах.
export const matchBattleBadges = results => {
  if (results?.finished !== true) return [];
  const humans = new Set(
    (results.players ?? []).filter(isHuman).map(entry => String(entry.playerId)),
  );
  const ids = [];
  for (const [playerId, badges] of badgeGroups(results)) {
    if (!humans.has(String(playerId))) continue;
    for (const badge of badges) ids.push(badge.id);
  }
  return badgeIdsOf(ids);
};

// Прогресс достижения считается из сырой статистики, в профиле он не хранится.
export const achievementProgress = (stats, achievement) => {
  const target = Math.max(0, count(achievement?.progress?.target));
  const current = Math.max(0, count(stats?.[achievement?.progress?.stat]));
  return { current: Math.min(current, target), target };
};

// Применить законченный матч: обновить статистику и выдать отметки выполнения.
export const applyMatchResults = (
  profile,
  results,
  completedAt = now(),
  catalog = achievements,
) => {
  const deltas = matchStatDeltas(results);
  const stats = { ...(profile?.stats ?? {}) };
  for (const key of STORED_STAT_KEYS) stats[key] = count(stats[key]) + count(deltas[key]);
  for (const key of DERIVED_STAT_KEYS) delete stats[key];

  const battleBadges = badgeIdsOf([
    ...(profile?.battleBadges ?? []),
    ...matchBattleBadges(results),
  ]);
  const heroStats = { ...(profile?.heroStats ?? {}) };
  for (const [heroId, delta] of Object.entries(matchHeroStats(results))) {
    const current = heroStats[heroId] ?? { matches: 0, wins: 0 };
    heroStats[heroId] = {
      matches: count(current.matches) + count(delta.matches),
      wins: count(current.wins) + count(delta.wins),
    };
  }
  const evaluationStats = { ...stats, battleHeroAchievements: battleBadges.length };

  const progress = { ...(profile?.achievements ?? {}) };
  const completed = id => progress[id]?.completed === true;

  let changed = true;
  while (changed) {
    changed = false;
    for (const achievement of catalog) {
      if (completed(achievement.id)) continue;
      if (achievement.requires && !completed(achievement.requires)) continue;
      const { current, target } = achievementProgress(evaluationStats, achievement);
      if (target > 0 && current >= target) {
        progress[achievement.id] = { completed: true, completedAt };
        changed = true;
      }
    }
  }

  return { ...profile, stats, battleBadges, heroStats, achievements: progress };
};

const looksFinished = state => state?.hook === 'gameEnd' || state?.winner != null;

// Записать финал партии ровно один раз: предыдущее состояние уже было завершено — пропускаем.
export const recordCompletedMatch = (
  previousState,
  nextState,
  profile = playerProfile,
) => {
  try {
    if (looksFinished(previousState) || !looksFinished(nextState)) return null;
    const results = matchResults(nextState);
    if (!results.finished) return null;

    const updated = applyMatchResults(profile, results);
    profile.stats = updated.stats;
    profile.battleBadges = updated.battleBadges;
    profile.heroStats = updated.heroStats;
    profile.achievements = updated.achievements;
    return profile;
  } catch (error) {
    console.warn(
      '[achievements] не удалось записать партию:',
      error instanceof Error ? error.message : error,
    );
    return null;
  }
};
