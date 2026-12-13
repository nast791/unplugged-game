#!/usr/bin/env node
/**
 * **Информированность оси**: несёт ли мера больше, чем признак, — на одних и тех же позициях (§89.6).
 *
 * Зачем. Из листа снят последний выученный вес семейства угроз — `handRisk` (доля колоды соперника,
 * которая наказывает широкую руку). После снятия точность фита упала на 3,8 п.п. (§89.7), и есть две
 * версии: (а) признак был корреляцией с другими признаками, (б) он нёс знание, которого цена давления
 * (`bot/play/prices.js: handPressureOf`) не покрывает. Переключать признак геном уже нельзя — его нет в
 * `featureNames`, поэтому проверка идёт **сравнением моделей на одних строках**:
 *
 *   A — 133 текущих признака;
 *   B — A + реконструкция снятого `handRisk`;
 *   C — A + цена давления на руку;
 *   D — A + оба.
 *
 * Если B заметно выше A, а C ≈ A — признак нёс своё знание, и его надо формулировать ценой, а не
 * возвращать весом. Если B ≈ A — он был корреляцией. Если C выше A — цена добавляет то, чего в листе нет.
 *
 * Позиции играет `trade` (лист не читает), подпись — исход партии, как в обучении. Признак восстановлен
 * **только здесь**: в лист он не возвращается, это проба, а не фича.
 *
 *   node bot/tools/axis-info.js --games=200
 */
import { cardById, deckCardIds, heroIds as pool, matchups } from '../play/pool.js';
import { featureNames, featuresOf } from '../play/value.js';
import { handPressureOf } from '../play/prices.js';
import { accuracyOf, emptyWeights, fit } from '../learn/model.js';
import { numberArg, stringArg } from '../learn/args.js';
import { playDuel } from '../play/duel.js';

/** Снятый в §89 признак — реконструкция старой формулы (доля его колоды, наказывающая мою руку). */
const riskCache = new Map();
const rivalRiskOf = heroId => {
  const key = String(heroId ?? '');
  if (riskCache.has(key)) return riskCache.get(key);
  const deck = deckCardIds(key);
  const thresholds = new Map();
  for (const cardId of deck) {
    for (const rule of cardById(cardId)?.rules ?? []) {
      for (const fact of [...(rule.when ?? []), ...(rule.any ?? []).flat()]) {
        if (String(fact?.fact) !== 'HAND') continue;
        const params = fact?.params ?? {};
        if (String(params.of ?? '') !== '$enemy' || params.min == null) continue;
        const min = Number(params.min) || 0;
        thresholds.set(min, (thresholds.get(min) ?? 0) + 1 / Math.max(1, deck.length));
      }
    }
  }
  const list = [...thresholds.entries()];
  riskCache.set(key, list);
  return list;
};

const handRiskOf = (mine, others) => {
  if (mine == null) return 0;
  const hand = (mine.hand?.cards ?? []).length;
  let risk = 0;
  for (const rival of others) {
    for (const [min, share] of rivalRiskOf(rival?.heroId)) {
      if (hand >= min) risk += share;
    }
  }
  return Math.min(1, risk);
};

const games = Math.max(1, numberArg('games', 200));
const policy = stringArg('policy', 'trade');
const sampleEvery = Math.max(1, numberArg('sample-every', 2));
const from = Math.max(1, numberArg('from', 1));
const epochs = Math.max(1, numberArg('epochs', 300));
const rate = numberArg('rate', 0.05);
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

const rows = [];
let finished = 0;
for (const spec of specs) {
  const collected = [];
  const report = playDuel({
    ...spec,
    onStep: ({ step, state, playerId }) => {
      if (step % sampleEvery !== 0) return;
      const me = (state.players ?? []).find(player => String(player.id) === String(playerId)) ?? null;
      const others = (state.players ?? []).filter(player => String(player.id) !== String(playerId));
      collected.push({
        playerId: String(playerId),
        features: featuresOf(state, playerId),
        handRisk: handRiskOf(me, others),
        price: handPressureOf(state, me),
      });
    },
  });
  const winner = report.status === 'finished' ? report.state?.winner : null;
  if (winner == null) continue;
  finished += 1;
  for (const row of collected) rows.push({ ...row, label: row.playerId === String(winner) ? 1 : 0 });
}

console.log(`позиций ${rows.length} из ${finished}/${games} партий (политика ${policy})`);
if (rows.length === 0) {
  console.error('нет данных: партии не дошли до конца');
  process.exit(1);
}

const holdout = rows.filter((_, index) => index % 5 === 0);
const train = rows.filter((_, index) => index % 5 !== 0);

/** Модель — список колонок: 133 признака плюс, может быть, `handRisk` и цена. */
const columnOf = {
  handRisk: row => row.handRisk,
  price: row => row.price,
};
const model = (name, extra) => ({
  name,
  names: [...featureNames, ...extra],
  features: row => [...row.features, ...extra.map(key => columnOf[key](row))],
  extra,
});

const models = [
  model('A: 133 признака', []),
  model('B: + handRisk', ['handRisk']),
  model('C: + цена давления', ['price']),
  model('D: + оба', ['handRisk', 'price']),
];

const results = [];
for (const entry of models) {
  const shape = list => list.map(row => ({ features: entry.features(row), label: row.label }));
  const weights = fit(shape(train), entry.names, {
    epochs,
    rate,
    weights: emptyWeights(entry.names),
  });
  const checked = accuracyOf(shape(holdout), entry.names, weights);
  results.push({ name: entry.name, checked });
  // веса добавленных колонок: ими видно, взялся ли столбец вообще (ноль — «не пригодился»)
  const extra = entry.extra
    .map(key => `${key} ${(Number(weights[key]) || 0).toFixed(3)}`)
    .join(', ');
  console.log(
    `  ${entry.name}: проверка ${(checked * 100).toFixed(1)}%${extra === '' ? '' : ` (вес: ${extra})`}`,
  );
}

const base = results[0].checked;
console.log('\nпротив A:');
for (const row of results.slice(1)) {
  const delta = (row.checked - base) * 100;
  console.log(`  ${row.name}: ${delta >= 0 ? '+' : ''}${delta.toFixed(1)} п.п.`);
}

/** Насколько цена и признак — одно и то же: корреляция по позициям. */
const mean = values => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
const risk = rows.map(row => row.handRisk);
const price = rows.map(row => row.price);
const meanRisk = mean(risk);
const meanPrice = mean(price);
let covariance = 0;
let riskVar = 0;
let priceVar = 0;
for (let index = 0; index < rows.length; index += 1) {
  const a = risk[index] - meanRisk;
  const b = price[index] - meanPrice;
  covariance += a * b;
  riskVar += a * a;
  priceVar += b * b;
}
const correlation = covariance / Math.max(1e-9, Math.sqrt(riskVar * priceVar));
console.log(
  `\nкорреляция признака и цены: ${correlation.toFixed(2)} ` +
    `(цена > 0 в ${((price.filter(value => value > 0).length / Math.max(1, rows.length)) * 100).toFixed(0)}% позиций)`,
);
