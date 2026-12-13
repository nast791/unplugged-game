#!/usr/bin/env node
/**
 * **Перебор решений**: меняет ли гейт `BOT_GENE_*` выбор бота на одних и тех же позициях (§89).
 *
 * Зачем не винрейт. Цены (`outsideWorth`) входят только в лист, а лист читает поиск: гейт-2×2 на
 * матрице — это 4 ячейки по 900 партий, ≈4,5 ч, и эффект в единицы п.п. там тонет в шуме ±6 на героя.
 * Поэтому вклад меряется **на решении**: для каждой позиции варианты перечисляются тем же кодом, что у
 * поиска (`decide.js: actionsFor`), каждый вариант доигрывается одним шагом и оценивается листом
 * (`value.js: scoreOf`, тот же `SEARCH_EVAL=net`). Сравниваются два прогона с разным окружением:
 * сколько решений перевернулось и насколько изменился отрыв лучшего варианта от второго.
 *
 * Позиции играет быстрый предлагатель (`--policy=trade`, он лист не читает), поэтому решение
 * считается один раз на позицию, а не ищется деревом: инструмент меряет **предпочтение листа**, а не
 * силу поиска. Один прогон — один дамп:
 *
 *   node bot/tools/gates.js --games=60 --out=.workbuddy/gates/on.json
 *   $env:BOT_GENE_SWARMPRICE='0'; node bot/tools/gates.js --games=60 --out=.workbuddy/gates/swarm0.json
 *   node bot/tools/gates.js --compare=.workbuddy/gates/on.json,.workbuddy/gates/swarm0.json
 *
 * Гейты читаются при загрузке `policy.js` (`bot/play/policy.js: gene`), поэтому ячейка — это **отдельный
 * процесс**, а не переключение в середине прогона.
 */
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { playDuel } from '../play/duel.js';
import { actionsFor } from '../play/decide.js';
import { scoreOf } from '../play/value.js';
import trainedWeights from '../play/value-weights.js';
import { matchups, heroIds as pool } from '../play/pool.js';
import { runAction } from '#shared/publicApi.js';
import { numberArg, stringArg } from '../learn/args.js';

/** Ключ действия без игрока: по нему видно, **что** выбрано, но не кто ходил. */
const keyOf = action => {
  const { playerId, ...rest } = action ?? {};
  return JSON.stringify(rest);
};

/**
 * Решение позиции: варианты по убыванию оценки листа. Возвращает `null`, когда вариантов меньше двух —
 * переворачивать нечего.
 */
const decide = (state, playerId) => {
  const options = actionsFor(state, playerId, { policy: 'trade' });
  const offered = options.filter(entry => Number(entry.weight) > 0);
  const entries = (offered.length > 0 ? offered : options).filter(entry => entry?.action != null);
  if (entries.length < 2) return null;

  const scored = [];
  for (const entry of entries) {
    let score = null;
    try {
      const after = runAction(state, { ...entry.action, playerId });
      score = scoreOf(after, playerId, trainedWeights);
    } catch {
      // вариант, который движок отвергает, оценивать нечем: он и поиску не годится
      continue;
    }
    if (Number.isFinite(score)) scored.push({ key: keyOf(entry.action), score });
  }
  if (scored.length < 2) return null;

  scored.sort((left, right) => right.score - left.score);
  return { top: scored[0].key, score: scored[0].score, gap: scored[0].score - scored[1].score };
};

const out = stringArg('out', null);
const compare = stringArg('compare', null);

if (compare != null) {
  const [leftPath, rightPath] = compare.split(',').map(value => value.trim());
  if (leftPath == null || rightPath == null) {
    console.error('--compare=путь1,путь2');
    process.exit(1);
  }
  const left = JSON.parse(readFileSync(leftPath, 'utf8'));
  const right = JSON.parse(readFileSync(rightPath, 'utf8'));
  const decisions = Math.min(left.decisions.length, right.decisions.length);
  let flips = 0;
  let gapDelta = 0;
  const samples = [];
  for (let index = 0; index < decisions; index += 1) {
    const a = left.decisions[index];
    const b = right.decisions[index];
    if (a.top !== b.top) {
      flips += 1;
      if (samples.length < 8) samples.push({ index, a, b });
    }
    gapDelta += b.gap - a.gap;
  }
  console.log(`решений ${decisions} (из ${left.decisions.length} и ${right.decisions.length})`);
  console.log(
    `перевернулось ${flips} — ${((flips / Math.max(1, decisions)) * 100).toFixed(1)}% выбора; ` +
      `средний сдвиг отрыва ${(gapDelta / Math.max(1, decisions)).toFixed(4)}`,
  );
  for (const sample of samples) {
    console.log(`  #${sample.index}: ${sample.a.top} → ${sample.b.top}`);
  }
  process.exit(0);
}

if (out == null) {
  console.error('нужно --out=путь (или --compare=путь1,путь2)');
  process.exit(1);
}

const games = Math.max(1, numberArg('games', 60));
const policy = stringArg('policy', 'trade');
const sampleEvery = Math.max(1, numberArg('sample-every', 1));
const from = Math.max(1, numberArg('from', 1));
const requested = stringArg('heroes', '')
  .split(',')
  .map(value => value.trim())
  .filter(Boolean);
const heroes = requested.length > 0 ? requested : pool;
const pairs = matchups(heroes);

const specs = Array.from({ length: games }, (_, index) => {
  const pair = pairs[index % pairs.length];
  return {
    seed: from + Math.floor(index / pairs.length),
    heroA: pair.heroA,
    heroB: pair.heroB,
    policy,
    policyB: policy,
  };
});

const decisions = [];
let finished = 0;
for (const spec of specs) {
  const report = playDuel({
    ...spec,
    onStep: ({ step, state, playerId }) => {
      if (step % sampleEvery !== 0) return;
      const decision = decide(state, playerId);
      if (decision != null) decisions.push({ spec: `${spec.heroA}/${spec.heroB}`, seed: spec.seed, ...decision });
    },
  });
  if (report.status === 'finished') finished += 1;
}

const gates = Object.entries(process.env)
  .filter(([name]) => /^BOT_GENE_/.test(name))
  .sort(([left], [right]) => left.localeCompare(right))
  .map(([name, value]) => `${name}=${value}`);

const dump = {
  meta: {
    games,
    finished,
    policy,
    sampleEvery,
    from,
    heroes,
    gates,
    eval: process.env.SEARCH_EVAL ?? 'net',
  },
  decisions,
};
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(dump)}\n`, 'utf8');
console.log(
  `записано: ${out} — решений ${decisions.length}, партий до конца ${finished}/${games}, ` +
    `гейты ${gates.length > 0 ? gates.join(' ') : 'по умолчанию'}`,
);
