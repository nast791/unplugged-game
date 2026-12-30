#!/usr/bin/env node
/**
 * Обучение оценки на трассах поиска: экспертная итерация в миниатюре.
 *
 * 1. Самоиграет дорогая политика (`--policy=search`, обе стороны), партии пишутся выборкой позиций.
 * 2. Каждая позиция подписана исходом партии для того, кто в ней ходит: «я выиграл» / «я проиграл».
 * 3. Линейная модель (`bot/play/value.js`) учится отличать одно от другого — логистическая регрессия
 *    с L2-штрафом и обычным градиентным спуском.
 * 4. Качество проверяется на **других позициях** (каждая пятая не участвует в обучении), чтобы
 *    переобучение было видно.
 *
 * **Реальные партии** (`server/real-games.js` → `.data/real-games/games.jsonl`) подмешиваются к самоигре
 * по умолчанию: `bot/learn/real-games.js` проигрывает запись и делает те же позиции. `--real=none`
 * выключает, `--real=<путь>` задаёт другой файл/каталог, `--real-actors=ai|human|all`,
 * `--real-outcomes=all|won|lost`, `--real-since=<ISO>` (нижняя граница `savedAt`), `--real-after=<ISO>`
 * (строго новее — для дообучения только на новых партиях) и `--real-players=<N>` (2 — только дуэли)
 * управляют составом, `--real-weight=<число>` — весом (по умолчанию все решения, все исходы и вес 1).
 * `--init=<файл>` стартует фит с весов существующего артефакта (`value-weights.js`) вместо нулей, а
 * `--rows=<файл>` сохраняет позиции самоигры по ходу сбора и продолжает прерванный сбор с той же порции.
 * `--dry-run` считает модель и печатает метрики, но не трогает `value-weights.js`/`matchups.json`.
 *
 * Партии считаются в воркерах (`--workers=N`), потому что партия с поиском стоит секунды: 300 партий
 * в одном процессе — это 21 минута, на восьми ядрах — около двух. Быстрый набор даёт `--policy=trade`:
 * 2 000 партий за две минуты, но позиции приходят из жадной игры, а не из поиска.
 *
 * **Скорость обучения зависит от объёма выборки (m02640).** Градиент шагает по каждой позиции, поэтому
 * при 100 000 позиций шаг 0,5 уводит веса в насыщение за десяток эпох: три полных прогона подряд дали
 * 63,0%, 52,8% и 46,7% проверки — артефакт приходилось ждать лотереей. Умолчание снижено до `--rate=0.05`:
 * на 200 партиях проверка 61,6%, на 1500 — 68,6%. Правило прежнее: чем больше позиций, тем меньше шаг
 * (быстрым наборам `--policy=trade` хватает `--rate=0.02 --epochs=12`).
 *
 * Результат — `bot/play/value-weights.js`; поиск берёт его при `SEARCH_EVAL=net`.
 *
 * Запуск: `node bot/learn/train.js --games=300 --epochs=400 --workers=8`
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { matchups, heroIds as pool } from '../play/pool.js';
import { collectRows, loadRows, saveRows } from './collect.js';
import { loadRealRows } from './real-games.js';
import {
  accuracyOf,
  emptyWeights,
  fit,
  dotOf,
  percentileOf,
  scaleOfRows,
  weightsFromArtifact,
} from './model.js';
import { numberArg, stringArg } from './args.js';
import { baseFeatureNames, featureNames } from '../play/value.js';
import { projectPair } from '../play/matchups.js';

const games = Math.max(1, numberArg('games', 300));
const epochs = Math.max(1, numberArg('epochs', 400));
/** Шаг обучения: 0,5 уводил лист в насыщение (разброс проверки 46,7–63,0% на одних данных), 0,05 держит 61–69%. */
const rate = numberArg('rate', 0.05);
const l2 = numberArg('l2', 0.001);
const policy = stringArg('policy', 'search');
const sampleEvery = Math.max(1, numberArg('sample-every', 2));
const from = Math.max(1, numberArg('from', 1));
const workers = Math.max(0, numberArg('workers', 0));
const dryRun = process.argv.some(value => value === '--dry-run' || value === '--dry-run=1');
/** Реальные партии: по умолчанию `.data/real-games`, `--real=none` выключает, `--real=<путь>` — свой. */
const realArg = stringArg('real', null);
const realPath = realArg == null ? process.env.REAL_GAMES_DIR || '.data/real-games' : realArg.trim();
const realOn = realPath !== '' && !['none', 'off', '0', 'false'].includes(realPath.toLowerCase());
const realActors = stringArg('real-actors', 'all');
const realOutcomes = stringArg('real-outcomes', 'all');
const realSince = stringArg('real-since', null);
const realAfter = stringArg('real-after', null);
const realPlayers = stringArg('real-players', null);
const realWeight = Number.isFinite(numberArg('real-weight', 1)) ? Math.max(0, numberArg('real-weight', 1)) : 1;
const realSampleEvery = Math.max(1, numberArg('real-sample-every', sampleEvery));
const requested = stringArg('heroes', '')
  .split(',')
  .map(value => value.trim())
  .filter(Boolean);

const heroes = requested.length > 0 ? requested : pool;
const pairs = matchups(heroes);

/** Дообучение: `--init=<файл>` берёт веса из артефакта листа вместо старта с нулей. */
const initArg = stringArg('init', null);
const initPath = initArg == null || initArg.trim() === '' ? null : initArg.trim();
let initialWeights = emptyWeights(featureNames);
if (initPath != null) {
  try {
    const loaded = await import(pathToFileURL(resolve(initPath)).href);
    initialWeights = weightsFromArtifact(featureNames, loaded.default ?? loaded);
    console.log(`начальные веса: ${initPath}`);
  } catch (error) {
    console.error(
      `не прочитать начальные веса ${initPath}: ${error instanceof Error ? error.message : error}`,
    );
    process.exit(1);
  }
}

/** Задания на партии: пара героев по кругу, сид сдвигается на каждом обходе. */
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
// партии идут порциями: так прогресс виден и в прогоне воркерами, и в одном процессе
const chunkSize = Math.max(1, numberArg('chunk', 25));
/** Кэш строк (`--rows=<файл>`): позиции играются один раз, а фитов на них бывает несколько. */
const rowsPath = stringArg('rows', null);
const cache = rowsPath == null ? null : loadRows(rowsPath);
const selfRows = cache?.rows ?? [];
const cachedDone = cache?.done ?? (cache == null ? 0 : specs.length);
const pending = specs.slice(Math.min(cachedDone, specs.length));
if (pending.length > 0) {
  const collected = await collectRows(pending, {
    workers,
    sampleEvery,
    chunkSize,
    log: message => console.log(message),
    onChunk: ({ rows: part, done }) => {
      if (rowsPath != null) saveRows(rowsPath, [...selfRows, ...part], cachedDone + done);
    },
  });
  selfRows.push(...collected);
}

console.log(
  cache == null
    ? `позиций самоигры ${selfRows.length} из ${games} партий за ${((Date.now() - started) / 1000).toFixed(0)} с ` +
      `(воркеров ${workers > 0 ? workers : 'по умолчанию'}, героев ${pool.length} в выборке)`
    : pending.length > 0
      ? `позиций самоигры ${selfRows.length} из кэша ${rowsPath} (доиграно ${pending.length} партий)`
      : `позиций самоигры ${selfRows.length} из кэша ${rowsPath} (партии не игрались)`,
);

let real = {
  rows: [],
  games: 0,
  used: 0,
  records: 0,
  skipped: 0,
  filtered: 0,
  files: 0,
  exists: false,
  lastSavedAt: null,
};
if (realOn) {
  real = loadRealRows(realPath, {
    sampleEvery: realSampleEvery,
    actors: realActors,
    outcomes: realOutcomes,
    since: realSince,
    after: realAfter,
    players: realPlayers,
  });
  if (real.files === 0) {
    console.log(
      real.exists
        ? `реальных партий нет: ${realPath} пуст (самоигра идёт как раньше)`
        : `реальных партий нет: ${realPath} не найден (самоигра идёт как раньше)`,
    );
  } else {
    console.log(
      `реальные партии: использовано ${real.used} из ${real.records} записей ` +
        `(воспроизведено ${real.games}, отфильтровано ${real.filtered}, файлов ${real.files}, ` +
        `пропущено ${real.skipped}), позиций ${real.rows.length}, актёры ${realActors}, ` +
        `исход ${realOutcomes}, вес ${realWeight}` +
        (real.lastSavedAt == null ? '' : `, граница ${real.lastSavedAt}`),
    );
  }
  if (realWeight !== 1) for (const row of real.rows) row.weight = realWeight;
}

const rows = [...selfRows, ...real.rows];
if (rows.length === 0) {
  console.error('нет данных: партии не дошли до конца');
  process.exit(1);
}
console.log(
  `выборка обучения: самоигра ${selfRows.length} + реальные ${real.rows.length} = ${rows.length} позиций`,
);

/** Удержанная выборка — каждая пятая позиция: по ней видно переобучение. */
const holdout = rows.filter((_, index) => index % 5 === 0);
const train = rows.filter((_, index) => index % 5 !== 0);

const weights = fit(train, featureNames, {
  epochs,
  rate,
  l2,
  weights: initialWeights,
  onEpoch: (epoch, trained) => {
    if (epoch % 100 !== 0) return;
    console.log(
      `  эпоха ${epoch}: обучение ${(accuracyOf(train, featureNames, trained) * 100).toFixed(1)}%, ` +
        `проверка ${(accuracyOf(holdout, featureNames, trained) * 100).toFixed(1)}%`,
    );
  },
});

console.log('\nвеса базовых признаков:');
for (const name of featureNames.filter(entry => !entry.includes(':') && !entry.includes('@'))) {
  console.log(`  ${name}: ${weights[name].toFixed(3)}`);
}
/**
 * **Парный A/B смещения** (§89). Число «54,4% → 59,6%» из §88.1 сравнивало две **разные** выборки
 * (133 784 и 129 932 позиции) — то есть два фита на двух наборах, и разница могла быть свойством набора.
 * Здесь те же строки, тот же шаг и штраф: отличается только множитель смещения, поэтому число честное.
 * Стоит два дополнительных фита и не требует ни одной лишней партии.
 */
const paired = [0, 0.5].map(offsetScale => {
  const variant = fit(train, featureNames, {
    epochs,
    rate,
    l2,
    offsetScale,
    weights: initialWeights,
  });
  return {
    offsetScale,
    checked: accuracyOf(holdout, featureNames, variant, offsetScale),
  };
});
console.log(
  '\nпарный A/B смещения (те же строки, отличается только множитель): ' +
    paired
      .map(row => `×${row.offsetScale} → ${(row.checked * 100).toFixed(1)}%`)
      .join(', ') +
    `, ×1 → ${(accuracyOf(holdout, featureNames, weights) * 100).toFixed(1)}%`,
);
console.log(
  `\nвеса героев (${featureNames.length - baseFeatureNames.length} признаков) — в bot/play/value-weights.js`,
);
console.log(
  `\nитог: обучение ${(accuracyOf(train, featureNames, weights) * 100).toFixed(1)}%, ` +
    `проверка ${(accuracyOf(holdout, featureNames, weights) * 100).toFixed(1)}% ` +
    `(позиций ${train.length} / ${holdout.length})`,
);

/**
 * **Температура листа** (`bot/play/value.js: scaleOf`, §72). Артефакт хранит веса домноженными на 2, а
 * `tanh` сжимает сумму сам — поэтому шкала сжатия должна быть частью артефакта, иначе она устаревает от
 * прогона к прогону. Берём 90-й процентиль |суммы| уже **в артефактных единицах** и делим на 1,5: девять
 * позиций из десяти попадают в `tanh(±1,5)`, где производная ещё живая (`> 0,12`), а не 1%, как при
 * прежних 77% позиций за границей 3.
 */
const stored = holdout
  .map(row => Math.abs(2 * dotOf(featureNames, weights, row.features) + (Number(row.offset) || 0)))
  .sort((left, right) => left - right);
const scale = scaleOfRows(holdout, featureNames, weights);
const beyond = (values, limit) =>
  ((values.filter(value => value > limit).length / Math.max(1, values.length)) * 100).toFixed(1);
console.log(
  `\nтемпература листа: 90-й процентиль |суммы| ${percentileOf(stored, 0.9).toFixed(2)} → scale ${scale}; ` +
    `позиций с |сумма| > 3: ${beyond(stored, 3)}% до калибровки, ${beyond(stored.map(value => value / scale), 3)}% после`,
);

/** Оценке нужен диапазон `[-1, 1]`, а веса обучены на вероятностях: домножаем на 2 (внутри — `tanh`). */
const scaled = [
  `  "scale": ${scale},`,
  ...featureNames.map(
    name => `  ${JSON.stringify(name)}: ${Math.round(weights[name] * 2 * 1000) / 1000},`,
  ),
];

if (!dryRun) {
  writeFileSync(
    new URL('../play/value-weights.js', import.meta.url),
    [
      '/**',
      ' * Веса оценки (`bot/play/value.js`), обученные `bot/learn/train.js` на трассах поиска.',
      ` * Выборка: ${train.length} позиций обучения и ${holdout.length} проверки, точность на удержанных`,
      ` * позициях ${(accuracyOf(holdout, featureNames, weights) * 100).toFixed(1)}%. Файл перезаписывается обучением.`,
      ...(initPath != null
        ? [` * Дообучение: старт с весов \`${initPath}\`, а не с нулей.`]
        : []),
      ...(real.rows.length > 0
        ? [
            ` * Реальные партии: ${real.used} игр (${real.rows.length} позиций, вес ${realWeight}, ` +
              `актёры ${realActors}, исход ${realOutcomes}).`,
          ]
        : []),
      ...(real.lastSavedAt == null
        ? []
        : [` * Последняя использованная реальная запись: ${real.lastSavedAt}.`]),
      ' * Члены вне весов (`bot/play/value.js: outsideWorth`) входят в обучение смещением, а не весом:',
      ' * их считает лист, а тренер прибавляет к сумме перед сигмоидой (§88).',
      ' * `scale` — температура сжатия листа (`bot/play/value.js: scaleOf`): сырая сумма делится на неё.',
      ' */',
      'export default {',
      ...scaled,
      '};',
      '',
    ].join('\n'),
    'utf8',
  );
  console.log('записано: bot/play/value-weights.js');
} else {
  console.log('dry-run: bot/play/value-weights.js не записан');
}

/**
 * Матрица матчапов: проекция той же модели на пару «мой герой против этого соперника». Внутри пары
 * индикаторы героя и соперника постоянны, поэтому оценка сводится к коэффициентам базовых признаков
 * плюс константа — артефакт точный (проверяет `tests/unit/bot/matchups.test.js`), а не приблизительный.
 * Пишется дважды: `bot/play/matchups.json` для чтения и `bot/play/matchup-weights.js` как зеркало для бандла.
 */
const matchupTable = {};
for (const mine of pool) {
  for (const rival of pool) {
    if (mine === rival) continue;
    const projected = projectPair(weights, mine, rival);
    matchupTable[mine] ??= { vs: {} };
    matchupTable[mine].vs[rival] = {
      constant: Math.round(projected.constant * 2 * 1000) / 1000,
      weights: Object.fromEntries(
        Object.entries(projected.weights).map(([name, value]) => [
          name,
          Math.round(value * 2 * 1000) / 1000,
        ]),
      ),
    };
  }
}

const meta = {
  games,
  positions: rows.length,
  train: train.length,
  holdout: holdout.length,
  accuracy: Math.round(accuracyOf(holdout, featureNames, weights) * 1000) / 1000,
  // температура сжатия той же модели: `bot/play/matchups.js: pairScore` берёт её отсюда, чтобы проекция
  // пары давала то же число, что полный вектор (`bot/play/value.js: scaleOf`)
  scale,
  features: featureNames.length,
  policy,
  heroes: pool,
  init: initPath,
  real: {
    path: realOn ? realPath : null,
    games: real.games,
    used: real.used,
    positions: real.rows.length,
    skipped: real.skipped,
    actors: realActors,
    outcomes: realOutcomes,
    since: realSince,
    after: realAfter,
    lastSavedAt: real.lastSavedAt,
    players: realPlayers,
    filtered: real.filtered,
    weight: realWeight,
  },
};
const table = { meta, pairs: matchupTable };

if (!dryRun) {
  writeFileSync(
    new URL('../play/matchups.json', import.meta.url),
    `${JSON.stringify(table, null, 2)}\n`,
    'utf8',
  );
  writeFileSync(
    new URL('../play/matchup-weights.js', import.meta.url),
    [
      '/**',
      ' * Матрица матчапов — зеркало `bot/play/matchups.json` для бандла (в браузере нет `fs`).',
      ' * Файл **перезаписывается** обучением (`node bot/learn/train.js`): править руками нечего.',
      ' */',
      `export default ${JSON.stringify(table, null, 2)};`,
      '',
    ].join('\n'),
    'utf8',
  );
  console.log(
    `записано: bot/play/matchups.json и bot/play/matchup-weights.js (пар ${Object.keys(matchupTable).length * (pool.length - 1)})`,
  );
} else {
  console.log('dry-run: matchups.json и matchup-weights.js не записаны');
}
