#!/usr/bin/env node
/**
 * Парный A/B **смещения** в обучении оценки (§88.1): один сбор выборки, несколько фитов на **одних и тех
 * же** строках.
 *
 * Зачем отдельный инструмент. Число «54,4% → 59,6%» из §88.1 сравнивало две **разные** выборки: без
 * смещения было 133 784 позиции, со смещением — 129 932. Это два разных фита на двух разных наборах, и
 * разница в 5,2 п.п. могла быть свойством набора, а не смещения. Парный прогон на одних строках такого
 * вопроса не оставляет: отличается ровно один множитель в сумме.
 *
 * Заодно меряется коэффициент смещения: в артефакте он ровно 1 (`2·dot + offset`), то есть цена входит
 * жёстко, а не подбирается. Если 1 неверна, регрессия компенсирует её весами — цена превращается в
 * искажение остатка. Свип `--offset=0,0.25,0.5,1,1.5` показывает, где точность выше, и это единственный
 * способ проверить `ACTION_RAW` без отдельной волны гейтов.
 *
 * Запуск:
 *   node bot/tools/offset-ab.js --games=1200 --workers=12
 *   node bot/tools/offset-ab.js --games=300 --policy=trade --offset=0,0.5,1
 *
 * Ничего не пишет: артефакт обучения не трогается.
 */
import { matchups, heroIds as pool } from '../play/pool.js';
import { featureNames } from '../play/value.js';
import { collectRows, loadRows, saveRows } from '../learn/collect.js';
import { accuracyOf, emptyWeights, fit, scaleOfRows } from '../learn/model.js';
import { numberArg, numberListArg, stringArg } from '../learn/args.js';

const games = Math.max(1, numberArg('games', 1200));
const epochs = Math.max(1, numberArg('epochs', 300));
const rate = numberArg('rate', 0.05);
const l2 = numberArg('l2', 0.001);
const policy = stringArg('policy', 'search');
const sampleEvery = Math.max(1, numberArg('sample-every', 2));
const from = Math.max(1, numberArg('from', 1));
const workers = Math.max(0, numberArg('workers', 0));
const chunkSize = Math.max(1, numberArg('chunk', 60));
const multipliers = numberListArg('offset', [0, 0.25, 0.5, 1, 1.5]);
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

const started = Date.now();
/** Кэш строк (`--rows=<файл>`): свип коэффициента на одних позициях без повторной игры. */
const rowsPath = stringArg('rows', null);
const cache = rowsPath == null ? null : loadRows(rowsPath);
const rows =
  cache?.rows ??
  (await collectRows(specs, {
    workers,
    sampleEvery,
    chunkSize,
    log: message => console.log(message),
  }));
if (cache == null && rowsPath != null && rows.length > 0) saveRows(rowsPath, rows);

console.log(
  cache == null
    ? `позиций ${rows.length} из ${games} партий за ${((Date.now() - started) / 1000).toFixed(0)} с ` +
      `(политика ${policy}, воркеров ${workers > 0 ? workers : 'по умолчанию'})`
    : `позиций ${rows.length} из кэша ${rowsPath} (партии не игрались)`,
);
if (rows.length === 0) {
  console.error('нет данных: партии не дошли до конца');
  process.exit(1);
}

/** Та же удержанная доля, что у обучения: каждая пятая позиция. */
const holdout = rows.filter((_, index) => index % 5 === 0);
const train = rows.filter((_, index) => index % 5 !== 0);
console.log(`выборка ${train.length} / проверка ${holdout.length}\n`);

const table = [];
for (const multiplier of multipliers) {
  const weights = fit(train, featureNames, {
    epochs,
    rate,
    l2,
    offsetScale: multiplier,
    weights: emptyWeights(featureNames),
  });
  const scale = scaleOfRows(holdout, featureNames, weights, multiplier);
  const trained = accuracyOf(train, featureNames, weights, multiplier);
  const checked = accuracyOf(holdout, featureNames, weights, multiplier);
  table.push({ multiplier, trained, checked, scale });
  console.log(
    `  offset ×${multiplier}: обучение ${(trained * 100).toFixed(1)}%, ` +
      `проверка ${(checked * 100).toFixed(1)}%, scale ${scale}`,
  );
}

const base = table.find(row => row.multiplier === 1) ?? null;
if (base != null) {
  console.log('\nпротив артефактного коэффициента 1:');
  for (const row of table) {
    if (row.multiplier === 1) continue;
    const delta = (row.checked - base.checked) * 100;
    console.log(
      `  ×${row.multiplier}: проверка ${delta >= 0 ? '+' : ''}${delta.toFixed(1)} п.п.`,
    );
  }
}
