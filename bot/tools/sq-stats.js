#!/usr/bin/env node
/**
 * Разбор статистики побед Снежной королевы (§96): не сводная таблица, а разрезы — по месту (первый/второй),
 * по исходу (первое убийство или истощение), по сопернику. Отвечает на вопрос «цифра 38% — это свойство
 * героя, места или концовки».
 *
 *   $env:SEARCH_TIME='400'; node bot/tools/sq-stats.js --games=30 --workers=12
 */
import { runGamesParallel } from '../learn/parallel.js';
import { heroIds as pool, matchups } from '../play/pool.js';
import { numberArg, stringArg } from '../learn/args.js';

const games = Math.max(1, numberArg('games', 30));
const workers = Math.max(0, numberArg('workers', 12));
const heroId = stringArg('hero', 'snow-queen');
const policy = stringArg('policy', 'search');
const from = Math.max(1, numberArg('from', 1));

const seeds = Array.from({ length: games }, (_, index) => from + index);
const pairs = matchups(pool).filter(pair => pair.heroA === heroId || pair.heroB === heroId);
const specs = [];
for (const pair of pairs) {
  for (const seed of seeds) {
    specs.push({
      seed,
      heroA: pair.heroA,
      heroB: pair.heroB,
      policy,
      policyB: policy,
    });
  }
}

const reports = await runGamesParallel(specs, { workers });
const rows = [];
for (let index = 0; index < reports.length; index += 1) {
  const report = reports[index];
  if (report.status !== 'finished') continue;
  const spec = specs[index];
  const heroBFirst = (Number(spec.seed) || 1) % 2 === 0;
  const firstHero = heroBFirst ? spec.heroB : spec.heroA;
  const winner = String(report.state?.winner ?? '');
  const loser = spec.heroA === winner ? spec.heroB : spec.heroA;
  rows.push({
    opponent: spec.heroA === heroId ? spec.heroB : spec.heroA,
    first: firstHero === heroId,
    won: winner === heroId,
    steps: Number(report.steps) || 0,
    firstBloodHero: report.metrics?.firstBlood == null ? null : String(report.metrics.firstBlood),
    winnerIsFirstBlood: report.metrics?.firstBlood != null && String(report.metrics.firstBlood) === winner,
    loser,
  });
}

const share = (value, total) => ((value / Math.max(1, total)) * 100).toFixed(1);
const line = (label, list) => {
  const wins = list.filter(row => row.won).length;
  console.log(
    `  ${label.padEnd(26)} партий ${String(list.length).padStart(3)}, побед ${String(wins).padStart(3)} = ${share(wins, list.length)}%`,
  );
};

console.log(`герой ${heroId}, ${games} сидов на пару, полиция ${policy}, партий ${rows.length}`);
line('всего', rows);
line('первым', rows.filter(row => row.first));
line('вторым', rows.filter(row => !row.first));
for (const opponent of [...new Set(rows.map(row => row.opponent))].sort()) {
  line(`против ${opponent}`, rows.filter(row => row.opponent === opponent));
}
line('исход решило 1-е убийство', rows.filter(row => row.winnerIsFirstBlood));
line('исход — не первым убийством', rows.filter(row => !row.winnerIsFirstBlood));
const wonByFirstBlood = rows.filter(row => row.won && row.winnerIsFirstBlood).length;
const wonNotByFirstBlood = rows.filter(row => row.won && !row.winnerIsFirstBlood).length;
console.log(`  побед, где исход решило 1-е убийство: ${wonByFirstBlood}; побед иначе (позднее убийство или истощение): ${wonNotByFirstBlood}`);
const avg = list => (list.length === 0 ? 0 : list.reduce((sum, row) => sum + row.steps, 0) / list.length);
console.log(
  `  средняя длина: победа ${avg(rows.filter(row => row.won)).toFixed(0)} шагов, поражение ${avg(rows.filter(row => !row.won)).toFixed(0)}`,
);
