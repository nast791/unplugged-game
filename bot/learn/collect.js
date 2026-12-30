import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { runSampleGames } from './parallel.js';

/**
 * Сбор выборки для обучения партиями: одна функция на `bot/learn/train.js` и диагностику
 * (`bot/tools/offset-ab.js`). Порции нужны, чтобы прогресс был виден и в прогоне воркерами, и в
 * одном процессе, а память не упиралась в сотню тысяч позиций сразу.
 *
 * Возвращает плоский список строк `{ features, offset, label }` (`bot/learn/samples.js`).
 */
export const collectRows = async (
  specs,
  { workers = 0, sampleEvery = 2, chunkSize = 25, log = null, onChunk = null } = {},
) => {
  const rows = [];
  const chunk = Math.max(1, Number(chunkSize) || 1);

  for (let start = 0; start < specs.length; start += chunk) {
    const part = specs.slice(start, start + chunk);
    const collected = await runSampleGames(part, { workers, sampleEvery });
    for (const samples of collected) rows.push(...(samples ?? []));
    const done = Math.min(start + chunk, specs.length);
    onChunk?.({ rows, done });
    log?.(`  партий ${done}/${specs.length}, позиций ${rows.length}`);
  }

  return rows;
};

/**
 * **Кэш строк** (`--rows=<файл>`): позиции — самая дорогая часть обучения (1500 партий поиском — это
 * ~45 минут), а фитов на них бывает несколько (A/B смещения, свип коэффициента). Кэш лежит в
 * `.workbuddy/` (каталог вне репозитория) и переживает падение обучения: строки не играются заново.
 *
 * Формат — `{ done, rows }`, где `done` — сколько партий задания уже сыграно: сбор сохраняет кэш после
 * каждой порции и после обрыва продолжает с той же порции. Старый формат (просто массив) читается как
 * готовый кэш: раньше он писался только в конце сбора.
 */
export const loadRows = path => {
  if (!existsSync(path)) return null;
  const parsed = JSON.parse(readFileSync(path, 'utf8'));
  if (Array.isArray(parsed)) return { rows: parsed, done: null };
  if (parsed == null || !Array.isArray(parsed.rows)) return null;
  const done = Number(parsed.done);
  return { rows: parsed.rows, done: Number.isFinite(done) && done >= 0 ? done : null };
};

export const saveRows = (path, rows, done = null) => {
  mkdirSync(dirname(path), { recursive: true });
  const payload = done == null ? rows : { done, rows };
  writeFileSync(path, JSON.stringify(payload), 'utf8');
};
