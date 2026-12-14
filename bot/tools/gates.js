#!/usr/bin/env node
/**
 * **Перебор решений**: меняет ли гейт `BOT_GENE_*` (или слой множителей) выбор бота на одних и тех же
 * позициях (§89–§90).
 *
 * Зачем не винрейт. Цены (`outsideWorth`) входят только в лист, а лист читает поиск: гейт-2×2 на
 * матрице — это 4 ячейки по 900 партий, ≈4,5 ч, и эффект в единицы п.п. там тонет в шуме ±6 на героя.
 * Поэтому вклад меряется **на решении**: для каждой позиции варианты перечисляются тем же кодом, что у
 * поиска (`decide.js: actionsFor`), каждый вариант доигрывается одним шагом и оценивается листом
 * (`value.js: scoreOf`, тот же `SEARCH_EVAL=net`). Сравниваются два прогона с разным окружением:
 * сколько решений перевернулось, **какого класса** был переворот и насколько изменился отрыв.
 *
 * Три режима:
 *
 * 1. один дамп — `--out=<файл>`; гейт задаётся окружением, отдельным процессом (`BOT_GENE_*` читаются
 *    при загрузке `policy.js`):
 *
 *      node bot/tools/gates.js --games=30 --out=.workbuddy/gates/on.json
 *      $env:BOT_GENE_SWARMPRICE='0'; node bot/tools/gates.js --games=30 --out=.workbuddy/gates/swarm0.json
 *
 * 2. сравнение двух дампов — `--compare=a.json,b.json`: перевороты, их классы и примеры;
 *
 * 3. **контр-фактическая пара** — `--pair=matchup`: на **одной и той же** позиции перечисление считается
 *    дважды, с слоем матчап-множителей и без него. Так меряется слой, который меняет не оценку, а само
 *    перечисление вариантов, — там два разных прогона играли бы разные партии, и сравнение по индексу
 *    решений было бы неверным (§90.3).
 */
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { playDuel } from '../play/duel.js';
import { actionsFor } from '../play/decide.js';
import { descriptorOf } from '../play/descriptor.js';
import { outsideWorth, scoreOf } from '../play/value.js';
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
 * переворачивать нечего. `matchupProbe` — проба без слоя множителей (`decide.js: actionsFor`).
 */
const decide = (state, playerId, { matchupProbe = null, prices = null } = {}) => {
  const options = actionsFor(state, playerId, { policy: 'trade', matchupProbe });
  const offered = options.filter(entry => Number(entry.weight) > 0);
  const entries = (offered.length > 0 ? offered : options).filter(entry => entry?.action != null);
  if (entries.length < 2) return null;

  const scored = [];
  for (const entry of entries) {
    let score = null;
    let price = null;
    let after = null;
    try {
      after = runAction(state, { ...entry.action, playerId });
      score = scoreOf(after, playerId, trainedWeights, { prices });
      // сколько стоит **цена** этой позиции по сравнению с текущей: именно её разброс решает, может ли
      // цена вообще перевернуть выбор (§93: «структурный ноль» против «перебило другими членами»)
      price = outsideWorth(after, playerId, { prices });
    } catch {
      // вариант, который движок отвергает, оценивать нечем: он и поиску не годится
      continue;
    }
    if (Number.isFinite(score)) {
      scored.push({
        key: keyOf(entry.action),
        // дескриптор решения (§96.2): вид/цель/намерение шага — «стратегия», а не клик
        kind: descriptorOf(state, entry.action, after),
        score,
        price: Number(price) || 0,
        weight: Number(entry.weight) || 0,
      });
    }
  }
  if (scored.length < 2) return null;

  const byLeaf = [...scored].sort((left, right) => right.score - left.score);
  // выбор **предлагателя**: у `trade` решение — это максимум веса, а лист у поиска лишь оценивает уже
  // предложенное. Поэтому слой множителей меняет именно это, и мерить его надо отдельно (§90.4).
  // Равные веса — не выбор, а ничья: среди клеток и карт их бывает много, и сравнивать argmax нельзя
  const maxWeight = Math.max(...scored.map(entry => entry.weight));
  const best = scored.filter(entry => entry.weight >= maxWeight - 1e-6);
  const priceValues = scored.map(entry => entry.price);
  return {
    top: byLeaf[0],
    second: byLeaf[1],
    best,
    maxWeight,
    // разброс цены по кандидатам: 0 — цена у всех одинакова и перевернуть выбор физически не могла
    spread: Math.max(...priceValues) - Math.min(...priceValues),
    gap: byLeaf[0].score - byLeaf[1].score,
  };
};

const out = stringArg('out', null);
const compare = stringArg('compare', null);
const pair = stringArg('pair', null);

/** SHA-256 файла артефакта: им дампы одной модели отличаются от дампов другой (§93.5). */
const hashOf = url => createHash('sha256').update(readFileSync(url)).digest('hex').slice(0, 16);

/** Разбор пары «класс был → класс стал»: доля внутри одного класса и между разными. */
const kindReport = rows => {
  const pairs = new Map();
  for (const row of rows) {
    const key = `${row.from} → ${row.to}`;
    pairs.set(key, (pairs.get(key) ?? 0) + 1);
  }
  return [...pairs.entries()].sort((left, right) => right[1] - left[1]);
};

/**
 * Разбивка переворотов по **врагу** и по **моему герою**: вопрос «у каждого героя против каждого врага»
 * требует числа, а не конструкции (§92). Пары не печатаются: на 30 парах по ~110 решений три переворота
 * неотличимы от нуля, а группы по герою — это ~650 решений каждая.
 */
const shareReport = (decisions, rows, field) => {
  const totals = new Map();
  for (const decision of decisions) {
    const key = String(decision[field] ?? '—');
    totals.set(key, (totals.get(key) ?? 0) + 1);
  }
  const counts = new Map();
  for (const row of rows) {
    const key = String(row[field] ?? '—');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...totals.entries()]
    .map(([key, total]) => {
      const flips = counts.get(key) ?? 0;
      return { key, total, flips, share: (flips / Math.max(1, total)) * 100 };
    })
    .sort((left, right) => right.share - left.share);
};

if (compare != null) {
  const [leftPath, rightPath] = compare.split(',').map(value => value.trim());
  if (leftPath == null || rightPath == null) {
    console.error('--compare=путь1,путь2');
    process.exit(1);
  }
  const left = JSON.parse(readFileSync(leftPath, 'utf8'));
  const right = JSON.parse(readFileSync(rightPath, 'utf8'));
  if (Number(left.meta?.version ?? 0) !== Number(right.meta?.version ?? 0)) {
    console.error(
      `--compare: разные версии дампа (${left.meta?.version ?? '—'} и ${right.meta?.version ?? '—'}). ` +
        'Старый дамп без `spread`/`gapOff` молча дал бы NaN — переснимите ячейку.',
    );
    process.exit(1);
  }
  if (
    left.meta?.weightsHash != null &&
    right.meta?.weightsHash != null &&
    left.meta.weightsHash !== right.meta.weightsHash
  ) {
    console.error(
      `--compare: дампы сняты на разных весах (${left.meta.weightsHash} и ${right.meta.weightsHash}) — ` +
        'сравнение бессмысленно, переснимите обе ячейки.',
    );
    process.exit(1);
  }
  const decisions = Math.min(left.decisions.length, right.decisions.length);
  let flips = 0;
  let sameKind = 0;
  let gapDelta = 0;
  const rows = [];
  // классификация «могла ли цена вообще» (§93.2): разброс цены по кандидатам против отрыва без цен
  const classes = {
    structural: { total: 0, flips: 0 },
    weak: { total: 0, flips: 0 },
    strong: { total: 0, flips: 0 },
  };
  const cellClass = new Map();
  for (let index = 0; index < decisions; index += 1) {
    const a = left.decisions[index];
    const b = right.decisions[index];
    gapDelta += b.gap - a.gap;
    const spread = Math.abs(Number(a.spread) || 0);
    const gapOff = Math.abs(Number(a.gapOff) || 0);
    const kind = spread <= 1e-6 ? 'structural' : spread < gapOff ? 'weak' : 'strong';
    classes[kind].total += 1;
    const cellKey = `${a.heroId} vs ${a.rivalId}`;
    const cell = cellClass.get(cellKey) ?? { structural: 0, weak: 0, strong: 0, flips: 0 };
    cell[kind] += 1;
    if (a.top.key !== b.top.key) {
      flips += 1;
      classes[kind].flips += 1;
      cell.flips += 1;
      if (a.top.kind === b.top.kind) sameKind += 1;
      rows.push({
        from: a.top.kind,
        to: b.top.kind,
        index,
        a: a.top.key,
        b: b.top.key,
        heroId: a.heroId,
        rivalId: a.rivalId,
        kind,
      });
    }
    cellClass.set(cellKey, cell);
  }
  console.log(`решений ${decisions} (из ${left.decisions.length} и ${right.decisions.length})`);
  console.log(
    `перевернулось ${flips} — ${((flips / Math.max(1, decisions)) * 100).toFixed(1)}% выбора; ` +
      `внутри одного класса ${sameKind} (${((sameKind / Math.max(1, flips)) * 100).toFixed(0)}%), ` +
      `между классами ${flips - sameKind}; средний сдвиг отрыва ${(gapDelta / Math.max(1, decisions)).toFixed(4)}`,
  );
  console.log('\nмогла ли цена вообще (разброс цены против отрыва без цен):');
  for (const [name, label] of [
    ['structural', 'структурный ноль (разброс 0)'],
    ['weak', 'разброс меньше отрыва'],
    ['strong', 'разброс не меньше отрыва'],
  ]) {
    const entry = classes[name];
    console.log(
      `  ${label.padEnd(30)} решений ${String(entry.total).padStart(4)}, ` +
        `переворотов ${String(entry.flips).padStart(3)} — ${((entry.flips / Math.max(1, entry.total)) * 100).toFixed(1)}%`,
    );
  }
  console.log('\nпо ячейкам (партий в ячейке — из меты дампа; решений / структурных / переворотов):');
  const cells = [...cellClass.entries()].sort((x, y) => y[1].flips - x[1].flips);
  for (const [key, cell] of cells) {
    const total = cell.structural + cell.weak + cell.strong;
    const games = new Set(
      left.decisions
        .filter(row => `${row.heroId} vs ${row.rivalId}` === key)
        .map(row => `${row.spec}#${row.seed}`),
    ).size;
    console.log(
      `  ${key.padEnd(28)} партий ${String(games).padStart(2)} | решений ${String(total).padStart(4)} | ` +
        `структурных ${String(cell.structural).padStart(3)} | переворотов ${String(cell.flips).padStart(3)}`,
    );
  }
  const kinds = kindReport(rows);
  if (kinds.length > 0) {
    console.log('\nклассы переворотов:');
    for (const [key, count] of kinds.slice(0, 12)) console.log(`  ${key}: ${count}`);
  }
  for (const field of ['rivalId', 'heroId']) {
    const shares = shareReport(left.decisions.slice(0, decisions), rows, field);
    if (shares.length === 0) continue;
    console.log(`\nпо ${field === 'rivalId' ? 'врагу' : 'моему герою'} (перевороты / решения):`);
    for (const row of shares) {
      console.log(
        `  ${row.key.padEnd(12)} ${String(row.flips).padStart(3)} / ${String(row.total).padStart(4)} ` +
          `— ${row.share.toFixed(1)}%`,
      );
    }
  }
  process.exit(0);
}

if (pair != null) {
  if (pair !== 'matchup' && pair !== 'matchup-threat') {
    console.error('--pair: поддерживается `matchup` (весь слой) и `matchup-threat` (только дозы угроз)');
    process.exit(1);
  }
  // что выключаем в контр-фактическом варианте: `false` — весь слой, `'threat'` — четыре дозы
  const offMode = pair === 'matchup' ? false : 'threat';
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

  let decisions = 0;
  let weightDifferent = 0;
  let weightSameKind = 0;
  let ties = 0;
  let leafDifferent = 0;
  const rows = [];
  const examples = [];
  for (let index = 0; index < games; index += 1) {
    const heroPair = pairs[index % pairs.length];
    const seed = from + Math.floor(index / pairs.length);
    const report = playDuel({
      seed,
      heroA: heroPair.heroA,
      heroB: heroPair.heroB,
      policy,
      policyB: policy,
      onStep: ({ step, state, playerId }) => {
        if (step % sampleEvery !== 0) return;
        // Клоны — **страховка, а не лечение бага**: перечисление сейчас чистое (счётчика отходов нет с
        // §92, идемпотентность закреплена тестом `decide-idempotent.test.js`). Клон нужен на случай, если
        // в перечислении снова появится память: тогда две стороны пары обязаны её не делить (§92.2)
        const on = decide(structuredClone(state), playerId, { matchupProbe: null });
        if (on == null) return;
        const off = decide(structuredClone(state), playerId, { matchupProbe: offMode });
        decisions += 1;
        if (off == null) return;
        // ничья по весу: если лучшие множества пересекаются, предлагатель выбор не изменил
        const sameBest = on.best.some(entry => off.best.some(other => other.key === entry.key));
        if (!sameBest) {
          // множество лучших разошлось, но веса равны — это не выбор, а ничья среди одинаковых вариантов
          if (Math.abs(on.maxWeight - off.maxWeight) <= 1e-9) {
            ties += 1;
          } else {
            weightDifferent += 1;
            const onKind = on.best[0].kind;
            const offKind = off.best[0].kind;
            if (onKind === offKind) weightSameKind += 1;
            rows.push({ from: onKind, to: offKind });
            if (examples.length < 8) {
              examples.push({ withOn: on.best[0].key, withOff: off.best[0].key });
            }
          }
        }
        if (on.top.key !== off.top.key) leafDifferent += 1;
      },
    });
    if (report.status !== 'finished' && index + 1 === games) break;
  }

  const share = value => ((value / Math.max(1, decisions)) * 100).toFixed(1);
  console.log(
    `решений ${decisions}; выбор предлагателя меняется в ${weightDifferent} (${share(weightDifferent)}%), ` +
      `из них между классами ${weightDifferent - weightSameKind}; ничьих (вес равен, множества разошлись) ` +
      `${ties} (${share(ties)}%); верхний вариант листа — в ${leafDifferent} (${share(leafDifferent)}%)`,
  );
  const kinds = kindReport(rows);
  if (kinds.length > 0) {
    console.log('\nклассы переворотов предлагателя:');
    for (const [key, count] of kinds.slice(0, 12)) console.log(`  ${key}: ${count}`);
  }
  for (const example of examples) {
    console.log(`  ${example.withOn} → ${example.withOff}`);
  }
  process.exit(0);
}

if (out == null) {
  console.error('нужно --out=путь, --compare=путь1,путь2 или --pair=matchup');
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
      if (decision == null) return;
      // плечо «без цен» на **той же** позиции: `gap` и разброс цены без цен — чтобы анализировать
      // близость позиции, а не результат самой цены (эндогенность, §93.1). Считается вторым вызовом,
      // перечисление чистое (§92), поэтому стоимость — только время
      const off = decide(state, playerId, { prices: false });
      const me = (state.players ?? []).find(player => String(player.id) === String(playerId));
      const rival = (state.players ?? []).find(player => String(player.id) !== String(playerId));
      decisions.push({
        spec: `${spec.heroA}/${spec.heroB}`,
        seed: spec.seed,
        // по этим двум полям `--compare` раскладывает перевороты по врагу и по моему герою (§92)
        heroId: me?.heroId == null ? null : String(me.heroId),
        rivalId: rival?.heroId == null ? null : String(rival.heroId),
        // `gap` без цен — та же позиция, но без исследуемого воздействия (эндогенность, §93.1)
        gapOff: off == null ? null : off.gap,
        ...decision,
      });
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
    // версия формата дампа: поля добавляются (`spread`, `gapOff`, `spreadOff`), а `--compare` обязан
    // отказаться от смеси версий — иначе отсутствующее поле молча даёт NaN (третья ловушка «вакуумного
    // плеча» после `LIFEOPT=0` и переименования `matchup`, §93.3)
    version: 4,
    games,
    finished,
    policy,
    sampleEvery,
    from,
    heroes,
    gates,
    eval: process.env.SEARCH_EVAL ?? 'net',
    // отпечаток артефакта: сравнение дампов, снятых на разных весах, ловится автоматически — как версия
    // формата и как зонтик `BOT_GENE_PRICES` (§93.5). Считается по файлам, а не по памяти: две машины
    // с одной моделью дают один хеш
    weightsHash: hashOf(new URL('../play/value-weights.js', import.meta.url)),
    matchupsHash: hashOf(new URL('../play/matchups.json', import.meta.url)),
  },
  decisions,
};
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(dump)}\n`, 'utf8');
console.log(
  `записано: ${out} — решений ${decisions.length}, партий до конца ${finished}/${games}, ` +
    `гейты ${gates.length > 0 ? gates.join(' ') : 'по умолчанию'}`,
);
