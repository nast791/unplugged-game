#!/usr/bin/env node
/**
 * Матрица матчапов: каждая упорядоченная пара героев пула играет одну и ту же серию сидов, поэтому
 * винрейты пар сравнимы между собой. Печатает markdown — таблицу «кто кого» и сводку по каждому
 * герою (винрейт, длина, урон, покрытие колоды, распределение действий): её переносят в
 * `.docs/hero-balance.md`, а не пересказывают.
 *
 * Запуск: `pnpm test:matrix` — по умолчанию 30 партий на пару и 20 воркеров; это 600 партий при пяти
 * героях и 900 при шести (правило владельца, m01831): поиск стоит ≈57 с процессорного времени на партию,
 * поэтому серия 200 на пару — это 6000 партий и около 12 ч, так не меряем. Быстрая проверка — `--games=20`, пара
 * героев — `--heroes=anubis,ifrit`, другой набор сидов — `--from=500`,
 * политики сторон — `--policy=greedy --policy-b=random` (так меряется «лестница»: насколько
 * осмысленная игра сильнее случайной; замер идёт в обе стороны, поэтому времени вдвое больше).
 */
import {
  firstSeatWins,
  heroesTable,
  ladderAggregateLine,
  ladderLine,
  matrixTable,
  noiseMargin,
  runMatrix,
  seatLine,
  totalsLine,
  turnsLine,
} from './matchup.js';
import { policyNames } from '../play/policy.js';
import { DEFAULT_MAX_STEPS } from '../play/duel.js';
import { runMatrixParallel } from '../learn/parallel.js';
import { matchups, heroIds as poolHeroIds } from '../play/pool.js';
import { failuresOf, groupByReason, plural, showReport } from './sweep.js';

/** Числовой флаг вида `--имя=значение`. */
const numberArg = (name, fallback = null) => {
  const found = process.argv.find(value => value.startsWith(`--${name}=`));
  if (found == null) return fallback;
  const value = Number(found.slice(name.length + 3));
  return Number.isFinite(value) ? value : fallback;
};

/** Строковый флаг вида `--имя=значение`. */
const stringArg = (name, fallback = null) => {
  const found = process.argv.find(value => value.startsWith(`--${name}=`));
  return found == null ? fallback : found.slice(name.length + 3);
};

/** Политика по флагу: опечатка должна падать, а не тихо превращаться в `random`. */
const policyArg = (name, fallback) => {
  const value = stringArg(name, fallback);
  if (!policyNames.includes(value)) {
    console.error(`--${name}: неизвестная политика "${value}" (нужны ${policyNames.join(' | ')})`);
    process.exit(1);
  }
  return value;
};

const games = numberArg('games', 30);
const from = numberArg('from', 1);
const maxSteps = numberArg('max-steps', null);
const workers = numberArg('workers', 20);
const mapId = stringArg('map', 'generated');
const policy = policyArg('policy', 'search');
const policyB = stringArg('policy-b') == null ? null : policyArg('policy-b', policy);
const requested = (stringArg('heroes') ?? '')
  .split(',')
  .map(value => value.trim())
  .filter(Boolean);
const unknown = requested.filter(heroId => !poolHeroIds.includes(heroId));
if (unknown.length > 0) {
  console.error(`неизвестные герои: ${unknown.join(', ')} (в контенте: ${poolHeroIds.join(', ')})`);
  process.exit(1);
}
if (requested.length === 1) {
  console.error('--heroes: для матрицы нужны минимум два героя, например --heroes=anubis,ifrit');
  process.exit(1);
}

const heroes = requested.length === 0 ? poolHeroIds : requested;
const seeds = Array.from({ length: Math.max(1, games) }, (_, index) => from + index);

console.log(
  `матрица матчапов: героев ${heroes.length}, пар ${matchups(heroes).length}, ` +
    `по ${plural(seeds.length, ['партии', 'партиям', 'партиям'])} на пару ` +
    `(сиды ${seeds[0]}…${seeds[seeds.length - 1]}), поле ${mapId}, ` +
    `политика ${policy}${policyB ? ` против ${policyB} (в обе стороны)` : ''}, ` +
    `лимит партии ${maxSteps ?? DEFAULT_MAX_STEPS} шагов, ` +
    `${workers > 1 ? `воркеров ${workers}, ` : ''}` +
    `шум ±${noiseMargin(seeds.length).toFixed(1)}%`,
);

const started = Date.now();

/**
 * Партии независимы, поэтому с дорогой политикой (поиск) их считают воркеры: `--workers=N` делит
 * одну и ту же серию сидов между ядрами. По умолчанию всё считается в текущем процессе.
 */
const parallel =
  workers > 1
    ? await runMatrixParallel({
        heroes,
        seeds,
        mapId,
        policy,
        policyB,
        maxSteps,
        workers,
      })
    : null;
const pairResults = parallel
  ? parallel.pairResults
  : runMatrix({ heroes, seeds, mapId, policy, policyB, maxSteps }).pairResults;
const reports = pairResults.flatMap(pair => pair.reports);

/**
 * Лестница меряется в обе стороны: политика первого места сама по себе выигрывает 54–61%, поэтому
 * односторонний замер показывает место, а не силу политики. Встречный прогон — та же серия сидов с
 * политиками, поменянными местами (`policy` играет вторым).
 */
const mirrorPairs = parallel
  ? parallel.mirrorPairs
  : policyB
    ? runMatrix({
        heroes,
        seeds,
        mapId,
        policy: policyB,
        policyB: policy,
        maxSteps,
      }).pairResults
    : null;
if (mirrorPairs) reports.push(...mirrorPairs.flatMap(pair => pair.reports));

const failures = failuresOf(reports);

console.log(`\n## Матрица матчапов (винрейт героя строки)\n`);
console.log(matrixTable(pairResults, heroes));
console.log(`\n## Герои\n`);
console.log(heroesTable(reports, heroes));
console.log(`\n${totalsLine(reports)}`);

/**
 * Незавершённые партии (`stuck`): уложились ли они в лимит шагов. Прогон они не роняют — лимит
 * свойство бота, — но их источником бывает и баг: поэтому в отчёт идут и сиды, а не только счёт.
 * Винрейты считаются по дошедшим до конца, так что эти партии в средние не входят.
 */
const stuck = reports.filter(report => report.status === 'stuck');
if (stuck.length > 0) {
  const seeds = stuck
    .slice(0, 12)
    .map(report => `${report.matchup ?? '?'} сид ${report.seed}`)
    .join(', ');
  console.log(
    `не завершились: ${stuck.length} из ${reports.length}` +
      ` (${seeds}${stuck.length > 12 ? ', …' : ''})`,
  );
} else {
  console.log(`не завершились: 0 из ${reports.length}`);
}
console.log(turnsLine(reports));
console.log(seatLine(reports));
if (policyB) {
  console.log(ladderLine(pairResults, policy, policyB));
  console.log(
    ladderAggregateLine(firstSeatWins(pairResults), firstSeatWins(mirrorPairs), policy, policyB),
  );
}
console.log(
  '`!` — выход за коридор: матчап 30–70%, средний винрейт героя 40–60%; ' +
    'пометка «эталон» — Медуза, по ней равняются наши герои. ' +
    'Действия считаются кликами: маневр — это клик на объявление плюс клик на каждый шаг, ' +
    'поэтому доля перемещения у ходящего бота высокая',
);
console.log(`время: ${((Date.now() - started) / 1000).toFixed(1)} с`);

if (failures.length > 0) {
  console.error(`\nнаходок ${failures.length}:`);
  // по видам, а не по порядку: на длинной серии одно и то же падение приходит сотни раз
  for (const [reason, found] of groupByReason(failures)) {
    console.error(`\n[${found.length}×] ${reason}`);
    for (const report of found.slice(0, 2)) console.error(showReport(report));
  }
  process.exit(1);
}
