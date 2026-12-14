#!/usr/bin/env node
/**
 * **Проверка затяжки** (§97): удлиняет ли цена партии и сдвигает ли их к «без первого убийства».
 * Цена — отрицательный член листа, и в аудите направлений (§96.3) она чаще останавливает подход, чем
 * начинает (31 против 12). Здесь проверяется, видно ли это на уровне партии: длина, доля исходов по
 * первому убийству, доля пасов (`confirm`).
 *
 * Один прогон — одна рука; сравнение делается двумя запусками на **одних и тех же сидах**:
 *
 *   $env:SEARCH_TIME='400'; node bot/tools/drag-check.js --games=1 --workers=12 --out=.workbuddy/drag-on.json
 *   $env:SEARCH_TIME='400'; $env:BOT_GENE_PRICES='0'; node bot/tools/drag-check.js --games=1 --workers=12 --out=.workbuddy/drag-off.json
 *
 * `--games=1` на всех 30 упорядоченных парах = 30 партий. Аргумент `--heroes=` сужает набор.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { runGamesParallel } from '../learn/parallel.js';
import { matchups, heroIds as pool } from '../play/pool.js';
import { summarizeMetrics } from '../play/metrics.js';
import { numberArg, stringArg } from '../learn/args.js';

const games = Math.max(1, numberArg('games', 1));
const workers = Math.max(0, numberArg('workers', 12));
const policy = stringArg('policy', 'search');
const from = Math.max(1, numberArg('from', 1));
const out = stringArg('out', null);
const requested = stringArg('heroes', '')
  .split(',')
  .map(entry => entry.trim())
  .filter(Boolean);
const heroes = requested.length >= 2 ? requested : pool;

const seeds = Array.from({ length: games }, (_, index) => from + index);
const specs = [];
for (const pair of matchups(heroes)) {
  for (const seed of seeds) specs.push({ seed, heroA: pair.heroA, heroB: pair.heroB, policy, policyB: policy });
}

const reports = await runGamesParallel(specs, { workers });
const finished = reports.filter(report => report.status === 'finished');
const metrics = summarizeMetrics(finished);
const steps = finished.map(report => Number(report.steps) || 0);
const meanSteps = steps.length === 0 ? 0 : steps.reduce((sum, value) => sum + value, 0) / steps.length;
const firstBloodGames = finished.filter(report => report.metrics?.firstBlood != null).length;
const decidedByFirstBlood = metrics.totals.decidedByFirstBlood;
const confirms = Object.values(metrics.heroes ?? {}).reduce(
  (sum, row) => sum + (row.actions?.confirm ?? 0),
  0,
);
const totalActions = Object.values(metrics.heroes ?? {}).reduce(
  (sum, row) => sum + Object.values(row.actions ?? {}).reduce((inner, count) => inner + count, 0),
  0,
);

const summary = {
  games: specs.length,
  finished: finished.length,
  meanSteps: Number(meanSteps.toFixed(1)),
  firstBloodGames,
  decidedByFirstBlood,
  firstBloodShare: Number(((decidedByFirstBlood / Math.max(1, finished.length)) * 100).toFixed(1)),
  passShare: Number(((confirms / Math.max(1, totalActions)) * 100).toFixed(1)),
  confirms,
  totalActions,
  prices: process.env.BOT_GENE_PRICES ?? 'on',
  // строки по партиям: по ним считается парная разница между плечами (один сид на пару — один кластер)
  rows: reports.map((report, index) => {
    const spec = specs[index];
    const firstBloodDecided =
      report.status === 'finished' &&
      report.metrics?.firstBlood != null &&
      String(report.metrics.firstBlood) === String(report.state?.winner);
    return {
      heroA: spec.heroA,
      heroB: spec.heroB,
      seed: spec.seed,
      status: report.status,
      steps: Number(report.steps) || 0,
      firstBloodDecided,
      winner: String(report.state?.winner ?? ''),
    };
  }),
};
console.log(
  `партий ${summary.finished}/${summary.games}, средняя длина ${summary.meanSteps} шагов, ` +
    `первым убийством решено ${summary.firstBloodShare}% (${summary.decidedByFirstBlood}/${summary.finished}), ` +
    `пасы ${summary.passShare}% действий (${summary.confirms}/${summary.totalActions}), цены ${summary.prices}`,
);
if (out != null) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
}
