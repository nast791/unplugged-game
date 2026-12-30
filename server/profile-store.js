import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { normalizeHeroCosmetics } from '#shared/constants/cosmetics.js';
import { matchResults } from '#shared/helpers/results.js';
import { runAction } from '#shared/publicApi.js';
import { applyMatchResults } from './achievements.js';
import { playerProfile } from './content/profile/index.js';

/**
 * Профиль игрока на диске: память процесса теряет накопленную статистику при перезапуске,
 * поэтому снимок лежит в `.data/profile.json`. При первом запуске без снимка статистика
 * восстанавливается по записанным реальным партиям `.data/real-games/games.jsonl`.
 */
const baseProfile = structuredClone(playerProfile);
let loaded = false;

const profileFile = () => process.env.PROFILE_FILE || resolve(process.cwd(), '.data/profile.json');
const realGamesFile = () =>
  join(process.env.REAL_GAMES_DIR || resolve(process.cwd(), '.data/real-games'), 'games.jsonl');

const playerHeroId = player => {
  const hero = (player?.fighters ?? []).find(fighter => fighter.type === 'hero');
  return String(hero?.id ?? player?.heroId ?? '');
};

const syntheticResults = record => ({
  finished: true,
  winner: record.winner == null ? null : String(record.winner),
  format: String(record.format ?? 'ffa'),
  players: (record.initial?.players ?? []).map((player, index) => ({
    playerId: String(player.id ?? index),
    control: String(player.control ?? 'human'),
    team: player.team ?? null,
    heroId: playerHeroId(player),
    stats: { damageTaken: 1 },
    terrainsCreated: {},
  })),
});

const replayResults = record => {
  let state = structuredClone(record.initial);
  for (const action of record.actions ?? []) {
    if (state?.winner != null || state?.hook === 'gameEnd') break;
    state = runAction(state, action);
  }
  if (state?.winner == null || String(state.winner) !== String(record.winner)) return null;
  const results = matchResults(state);
  return results.finished ? results : null;
};

/** Досчитать статистику по записям реальных партий; битые записи не роняют восстановление. */
export const backfillProfile = (profile, gamesFile = realGamesFile()) => {
  if (!existsSync(gamesFile)) return profile;
  let text = '';
  try {
    text = readFileSync(gamesFile, 'utf8');
  } catch {
    return profile;
  }

  let next = profile;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let record = null;
    try {
      record = JSON.parse(line);
    } catch {
      continue;
    }
    if (
      record?.version !== 1 ||
      record?.winner == null ||
      !record?.initial ||
      !Array.isArray(record.actions)
    ) {
      continue;
    }

    let results = null;
    try {
      results = replayResults(record);
    } catch {
      results = null;
    }
    if (!results) results = syntheticResults(record);
    if (!results.players.length) continue;
    next = applyMatchResults(next, results, record.savedAt ?? undefined);
  }
  return next;
};

const mergeStored = stored => ({
  ...structuredClone(baseProfile),
  ...stored,
  stats: { ...baseProfile.stats, ...(stored.stats ?? {}) },
  heroStats: { ...(stored.heroStats ?? {}) },
  battleBadges: Array.isArray(stored.battleBadges) ? [...stored.battleBadges] : [],
  achievements: { ...(stored.achievements ?? {}) },
  heroCosmetics: normalizeHeroCosmetics(stored.heroCosmetics),
  titles: Array.isArray(stored.titles) ? stored.titles : [],
});

const replaceProfile = next => {
  for (const key of Object.keys(playerProfile)) delete playerProfile[key];
  Object.assign(playerProfile, next);
};

export const loadProfileStore = () => {
  if (loaded) return playerProfile;
  const file = profileFile();
  let stored = null;
  if (existsSync(file)) {
    try {
      stored = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      stored = null;
    }
  }

  if (stored) {
    replaceProfile(mergeStored(stored));
  } else {
    replaceProfile(backfillProfile(structuredClone(baseProfile)));
    saveProfileStore();
  }
  loaded = true;
  return playerProfile;
};

export const saveProfileStore = () => {
  try {
    const file = profileFile();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(playerProfile, null, 2), 'utf8');
  } catch (error) {
    console.warn(
      '[profile-store] не удалось сохранить профиль:',
      error instanceof Error ? error.message : error,
    );
  }
};

