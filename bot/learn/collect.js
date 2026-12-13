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
  { workers = 0, sampleEvery = 2, chunkSize = 25, log = null } = {},
) => {
  const rows = [];
  const chunk = Math.max(1, Number(chunkSize) || 1);

  for (let start = 0; start < specs.length; start += chunk) {
    const part = specs.slice(start, start + chunk);
    const collected = await runSampleGames(part, { workers, sampleEvery });
    for (const samples of collected) rows.push(...(samples ?? []));
    log?.(`  партий ${Math.min(start + chunk, specs.length)}/${specs.length}, позиций ${rows.length}`);
  }

  return rows;
};

/**
 * **Кэш строк** (`--rows=<файл>`): позиции — самая дорогая часть обучения (1500 партий поиском — это
 * ~45 минут), а фитов на них бывает несколько (A/B смещения, свип коэффициента). Кэш лежит в
 * `.workbuddy/` (каталог вне репозитория) и переживает падение обучения: строки не играются заново.
 */
export const loadRows = path => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null);

export const saveRows = (path, rows) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(rows), 'utf8');
};
