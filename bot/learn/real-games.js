import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { runAction } from '#shared/publicApi.js';
import { featuresOf, outsideWorth } from '../play/value.js';
import { teamWon } from '../play/teams.js';

/**
 * Чтение записанных реальных партий (`server/real-games.js`) в строки обучения.
 *
 * Запись — стартовое состояние, действия и победитель. Партия проигрывается заново тем же движком
 * (`runAction`), поэтому позиции получаются ровно теми, что видел игрок/бот в момент решения. Для каждой
 * позиции — те же признаки и смещение `outsideWorth`, что у самоигры (`bot/learn/samples.js`), а подпись
 * ставится по победителю партии. Форматы `ffa` (2–4 места) и `teams_2v2` (победа союзника — общая) и
 * совпадение победителя при воспроизведении — проверка: запись старого контента или битый след в выборку
 * не попадает, а считается в `skipped`.
 *
 * `actors`: `all` — все решения партии (как в самоигре), `ai` — только решения компьютерных мест,
 * `human` — только человеческие. По умолчанию `all`: модель оценивает позицию с точки зрения того, кто
 * в ней ходит, и самоигра учит её так же с обеих сторон.
 * `outcomes`: `all` — все строки, `won` — только строки победителя, `lost` — только проигравшего.
 * `--real-actors=human --real-outcomes=won` даёт решения человека только из выигранных им партий.
 * `since` — нижняя граница `savedAt` (ISO, UTC, включительно), `after` — верхняя граница (строго
 * новее, для дообучения только на новых партиях), `players` — число игроков в партии (2 — дуэль).
 * Отфильтрованные записи считаются в `filtered`, а не в `skipped`. `lastSavedAt` — самый новый
 * `savedAt` среди записей, прошедших границы: его сохраняют, чтобы следующий прогон взял только
 * партии новее этого момента.
 */
const ACTOR_MODES = new Set(['all', 'ai', 'human']);
const OUTCOME_MODES = new Set(['all', 'won', 'lost']);
const RECORDED_FORMATS = new Set(['ffa', 'teams_2v2']);

const filesOf = path => {
  if (!existsSync(path)) return [];
  const info = statSync(path);
  if (info.isFile()) return [path];
  if (!info.isDirectory()) return [];
  return readdirSync(path)
    .filter(name => name.endsWith('.jsonl'))
    .sort()
    .map(name => join(path, name));
};

const linesOf = path => {
  const text = readFileSync(path, 'utf8');
  return text.split(/\r?\n/).filter(line => line.trim() !== '');
};

/**
 * Проиграть запись и вернуть строки `{ features, offset, label, source }`.
 * `games` — сколько партий воспроизвелось; `records` — сколько строк прочитано; `skipped` — сколько
 * строк/партий отброшено (битый JSON, не тот формат, не сошёлся победитель, упал движок).
 */
export const loadRealRows = (
  path,
  {
    sampleEvery = 2,
    actors = 'all',
    outcomes = 'all',
    since = null,
    after = null,
    players = null,
  } = {},
) => {
  const actorsMode = ACTOR_MODES.has(String(actors)) ? String(actors) : 'all';
  const outcomesMode = OUTCOME_MODES.has(String(outcomes)) ? String(outcomes) : 'all';
  const sinceValue = since == null || String(since).trim() === '' ? null : String(since).trim();
  const afterValue = after == null || String(after).trim() === '' ? null : String(after).trim();
  const playersValue =
    players == null || String(players).trim() === '' ? null : Number(players);
  const every = Math.max(1, Number(sampleEvery) || 1);
  const files = filesOf(path);
  const rows = [];
  let records = 0;
  let games = 0;
  let used = 0;
  let skipped = 0;
  let filtered = 0;
  let lastSavedAt = null;

  if (files.length === 0) {
    return {
      rows,
      games,
      used,
      records,
      skipped,
      filtered,
      files: 0,
      exists: existsSync(path),
      lastSavedAt,
    };
  }

  for (const file of files) {
    let lines;
    try {
      lines = linesOf(file);
    } catch {
      skipped += 1;
      continue;
    }
    for (const line of lines) {
      records += 1;
      let record;
      try {
        record = JSON.parse(line);
      } catch {
        skipped += 1;
        continue;
      }
      if (
        record?.version !== 1 ||
        !RECORDED_FORMATS.has(record?.format) ||
        record?.winner == null ||
        record?.initial == null ||
        !Array.isArray(record.actions)
      ) {
        skipped += 1;
        continue;
      }
      if (sinceValue != null && String(record.savedAt ?? '') < sinceValue) {
        filtered += 1;
        continue;
      }
      if (afterValue != null && String(record.savedAt ?? '') <= afterValue) {
        filtered += 1;
        continue;
      }
      if (
        playersValue != null &&
        Number.isFinite(playersValue) &&
        (record.initial.players?.length ?? 0) !== playersValue
      ) {
        filtered += 1;
        continue;
      }
      const savedAt = String(record.savedAt ?? '');
      if (lastSavedAt == null || savedAt > lastSavedAt) lastSavedAt = savedAt;

      let state = structuredClone(record.initial);
      const samples = [];
      let broken = false;
      for (let index = 0; index < record.actions.length; index += 1) {
        const action = record.actions[index];
        if (state?.hook === 'gameEnd' || state?.winner != null) break;
        const actor = action?.playerId == null ? '' : String(action.playerId);
        const player = (state.players ?? []).find(entry => String(entry.id) === actor);
        if (player == null) {
          broken = true;
          break;
        }
        const control = String(player.control ?? 'human');
        const wanted =
          actorsMode === 'all' ||
          (actorsMode === 'ai' ? control === 'ai' : control !== 'ai');
        if (wanted && index % every === 0) {
          try {
            samples.push({
              features: featuresOf(state, actor),
              offset: outsideWorth(state, actor),
              playerId: actor,
            });
          } catch {
            broken = true;
            break;
          }
        }
        try {
          state = runAction(state, action);
        } catch {
          broken = true;
          break;
        }
      }
      if (broken || state?.winner == null || String(state.winner) !== String(record.winner)) {
        skipped += 1;
        continue;
      }

      games += 1;
      const winner = String(state.winner);
      const before = rows.length;
      for (const sample of samples) {
        const label =
          record.format === 'teams_2v2'
            ? teamWon(state, sample.playerId)
              ? 1
              : 0
            : sample.playerId === winner
              ? 1
              : 0;
        if (outcomesMode === 'won' && label !== 1) continue;
        if (outcomesMode === 'lost' && label !== 0) continue;
        rows.push({
          features: sample.features,
          offset: sample.offset,
          label,
          source: 'real',
        });
      }
      if (rows.length > before) used += 1;
    }
  }

  return {
    rows,
    games,
    used,
    records,
    skipped,
    filtered,
    files: files.length,
    exists: true,
    lastSavedAt,
  };
};

export default loadRealRows;
