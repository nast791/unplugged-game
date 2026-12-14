#!/usr/bin/env node
/**
 * **Доходит ли цена до сыгранного действия** (§94–§96): детерминированный поиск на одних состояниях.
 *
 * `bot/tools/gates.js` меряет ранжирование **листа** (`scoreOf`), а `trade` решает по весам и цену не читает
 * вовсе (§93.4: 0 расхождений из 150 партий). Вопрос «а меняется ли **сыгранное** действие» по партиям не
 * решается: поиск по времени недетерминирован (одна рука против себя — 6 из 6, §93.4). Здесь поиск
 * детерминирован: фиксированное число итераций, `timeMs: 0`, ГПСЧ из состояния (`search.js: rngOf`).
 *
 * На одном состоянии клонами запускается `searchAction` в плечах:
 *
 *   - **с ценами** (`prices: null`) — то, что играет бот;
 *   - **без цен** (`prices: false`) — база;
 *   - **placebo** (`prices: false` + шум той же амплитуды, `search.js: placeboOf`) — «пустышка»: не несёт
 *     информации, но возмущает лист так же сильно, как цена;
 *   - **контроль** (с ценами ещё раз) — детерминизм; **контроль бюджета** (итераций на одну меньше) — не
 *     объясняется ли разброс хрупкостью поиска на малом бюджете.
 *
 * Сравнение — по **дескриптору решения** (`bot/play/descriptor.js`): вид действия, роль цели, намерение шага.
 * `cell` против `cell` — та же стратегия; `cell:closer` против `cell:away` — другая.
 *
 * Выборка: `--balanced=1` — квота на **упорядоченную пару** «мой герой × враг» (нужно для таблицы 6×6);
 * без флага — квота на партию и равномерная выборка по её длине (агрегат по пулу).
 *
 *   node bot/tools/search-probe.js --games=40 --states=160 --iterations=24 --perturb=budget
 *   node bot/tools/search-probe.js --balanced=1 --states=900 --iterations=24
 */
import { actionsFor } from '../play/decide.js';
import { playDuel } from '../play/duel.js';
import { descriptorOf } from '../play/descriptor.js';
import { cardById, matchups, heroIds as pool } from '../play/pool.js';
import {
  appliedStatusPriceOf,
  handPressurePriceOf,
  healPriceOf,
  outsideWorth,
  statusPriceOf,
  swarmPriceOf,
} from '../play/value.js';
import { searchAction, searchBudget } from '../play/search.js';
import { runAction } from '#shared/publicApi.js';
import { numberArg, stringArg } from '../learn/args.js';

const keyOf = action => {
  const { playerId, ...rest } = action ?? {};
  return JSON.stringify(rest);
};
const playerOfState = (state, playerId) =>
  (state?.players ?? []).find(player => String(player.id) === String(playerId)) ?? null;
/** Короткая сводка позиции для аудита: рука, здоровье, тела, статусы (§96.3). */
const contextOf = position => {
  const state = position.state;
  const me = playerOfState(state, position.playerId);
  const rivals = (state?.players ?? []).filter(player => String(player.id) !== String(position.playerId));
  const hp = player =>
    (player?.fighters ?? [])
      .filter(fighter => (Number(fighter.currentHp) || 0) > 0)
      .map(fighter => `${fighter.type === 'hero' ? 'H' : 'A'}:${fighter.currentHp}`)
      .join(',');
  const statuses = player =>
    (player?.fighters ?? [])
      .flatMap(fighter => Object.keys(fighter.statuses ?? {}))
      .join(',');
  return (
    `рука ${me?.hand?.cards?.length ?? 0}/колода ${me?.deck?.cards?.length ?? 0}/сброс ${me?.discard?.cards?.length ?? 0}; ` +
    `мои ${hp(me)}; чужие ${rivals.map(rival => `[${hp(rival)}]`).join(' ')}` +
    `${statuses(me) ? `; мои статусы ${statuses(me)}` : ''}`
  );
};
/** Дескриптор для действия из позиции: шагу нужно состояние после, чтобы понять намерение. */
const describeIn = (position, action) => {
  if (action == null) return null;
  try {
    const after = runAction(position.state, { ...action, playerId: position.playerId });
    return descriptorOf(position.state, action, after);
  } catch {
    return descriptorOf(position.state, action, null);
  }
};
/** Оси цены: по ним раскладывается, **какая** цена развела выбранное и альтернативное действия (§97.1). */
const priceAxes = [
  ['swarmprice', swarmPriceOf],
  ['statusprice', statusPriceOf],
  ['statusnow', appliedStatusPriceOf],
  ['healprice', healPriceOf],
  ['handprice', handPressurePriceOf],
];
/** Разница цены по осям между состояниями после двух действий: `on − off` (отрицательное — цена выросла). */
const priceDeltaOf = (position, onAction, offAction) => {
  try {
    const afterOn = runAction(position.state, { ...onAction, playerId: position.playerId });
    const afterOff = runAction(position.state, { ...offAction, playerId: position.playerId });
    const meOn = playerOfState(afterOn, position.playerId);
    const meOff = playerOfState(afterOff, position.playerId);
    const delta = {};
    for (const [name, pick] of priceAxes) {
      delta[name] = (pick(afterOn, meOn) ?? 0) - (pick(afterOff, meOff) ?? 0);
    }
    return delta;
  } catch {
    return null;
  }
};

const games = Math.max(1, numberArg('games', 40));
const statesLimit = Math.max(1, numberArg('states', 160));
const iterations = Math.max(1, numberArg('iterations', 24));
const policy = stringArg('policy', 'trade');
const seed = Math.max(1, numberArg('seed', 1));
const stepEvery = Math.max(1, numberArg('step-every', 5));
const perturb = stringArg('perturb', '') === 'budget';
const balanced = stringArg('balanced', '') === '1';

const base = searchBudget();
const budgetWith = (prices, iterationsOverride = iterations, placebo = null, skipPrices = []) => ({
  ...base,
  timeMs: 0,
  iterations: iterationsOverride,
  prices,
  ...(placebo == null ? {} : { placebo }),
  ...(skipPrices.length > 0 ? { skipPrices } : {}),
});

/**
 * Сбор состояний. Две стратегии:
 *
 * - **по партии** (умолчание): квота `ceil(states / games)`, из собранных за партию берутся равномерно
 *   разнесённые — 80 состояний это 20 партий по четыре (ошибка §94.5: одна партия заполняла всё);
 * - **по паре** (`--balanced=1`): у каждой из 30 упорядоченных пар своя квота `ceil(states / 30)`,
 *   позиции берутся из партий по всей длине. Тогда ячейка 6×6 имеет одинаковый знаменатель.
 */
const quota = Math.max(1, Math.ceil(statesLimit / (balanced ? matchups(pool).length : games)));
const positions = [];
const cellCounts = new Map();
const takeState = entry => {
  positions.push({ ...entry, state: structuredClone(entry.state) });
  cellCounts.set(`${entry.heroId} > ${entry.rivalId}`, (cellCounts.get(`${entry.heroId} > ${entry.rivalId}`) ?? 0) + 1);
};

if (balanced) {
  const limit = Math.max(1, Math.ceil(statesLimit / quota));
  const ordered = matchups(pool);
  const full = () =>
    ordered.every(pair => (cellCounts.get(`${pair.heroA} > ${pair.heroB}`) ?? 0) >= quota);
  outer: for (let index = 0; index < limit; index += 1) {
    for (const pair of ordered) {
      if (positions.length >= statesLimit || full()) break outer;
      const collected = [];
      playDuel({
        // свой сид на каждую итерацию: иначе 30 партий повторяли бы одну и ту же игру
        seed: seed + index,
        heroA: pair.heroA,
        heroB: pair.heroB,
        policy,
        policyB: policy,
        onStep: ({ step, state, playerId }) => {
          if (step % stepEvery !== 0) return;
          const me = (state.players ?? []).find(player => String(player.id) === String(playerId));
          const rival = (state.players ?? []).find(player => String(player.id) !== String(playerId));
          const heroId = String(me?.heroId ?? '');
          const rivalId = String(rival?.heroId ?? '');
          if ((cellCounts.get(`${heroId} > ${rivalId}`) ?? 0) >= quota) return;
          const options = actionsFor(state, playerId, { policy });
          const offered = options.filter(entry => Number(entry.weight) > 0);
          const entries = (offered.length > 0 ? offered : options).filter(entry => entry?.action != null);
          if (entries.length < 2) return;
          collected.push({
            step,
            state,
            playerId,
            entries: entries.map(entry => ({ action: entry.action, weight: entry.weight })),
            heroId,
            rivalId,
            game: `${pair.heroA}/${pair.heroB}#${seed + Math.floor(index / matchups(pool).length)}`,
          });
        },
      });
      for (const entry of collected) {
        if ((cellCounts.get(`${entry.heroId} > ${entry.rivalId}`) ?? 0) >= quota) continue;
        takeState(entry);
        if (positions.length >= statesLimit) break;
      }
    }
  }
} else {
  for (let index = 0; index < games; index += 1) {
    const pair = matchups(pool)[index % matchups(pool).length];
    const collected = [];
    playDuel({
      seed: seed + Math.floor(index / matchups(pool).length),
      heroA: pair.heroA,
      heroB: pair.heroB,
      policy,
      policyB: policy,
      onStep: ({ step, state, playerId }) => {
        if (step % stepEvery !== 0) return;
        const options = actionsFor(state, playerId, { policy });
        const offered = options.filter(entry => Number(entry.weight) > 0);
        const entries = (offered.length > 0 ? offered : options).filter(entry => entry?.action != null);
        if (entries.length < 2) return;
        const me = (state.players ?? []).find(player => String(player.id) === String(playerId));
        const rival = (state.players ?? []).find(player => String(player.id) !== String(playerId));
        collected.push({
          step,
          state,
          playerId,
          entries: entries.map(entry => ({ action: entry.action, weight: entry.weight })),
          heroId: String(me?.heroId ?? ''),
          rivalId: String(rival?.heroId ?? ''),
          game: `${pair.heroA}/${pair.heroB}#${seed + Math.floor(index / matchups(pool).length)}`,
        });
      },
    });
    const stride = Math.max(1, Math.floor(collected.length / quota));
    for (let take = 0; take < collected.length && positions.length < (index + 1) * quota; take += stride) {
      takeState(collected[take]);
    }
  }
}

/** Амплитуда «пустышки»: разброс цены по кандидатам этой позиции (max − min), ровно как у цены (§95.1). */
const priceSpreadOf = position => {
  const prices = [];
  for (const entry of position.entries) {
    try {
      const after = runAction(position.state, { ...entry.action, playerId: position.playerId });
      prices.push(outsideWorth(after, position.playerId));
    } catch {
      // отвергнутый движком вариант в цену не входит
    }
  }
  if (prices.length === 0) return 0;
  return Math.max(...prices) - Math.min(...prices);
};

const run = (position, prices, iterationsOverride = iterations, placebo = null, skipPrices = []) =>
  searchAction(
    structuredClone(position.state),
    position.playerId,
    position.entries,
    budgetWith(prices, iterationsOverride, placebo, skipPrices),
  );

let compared = 0;
let differing = 0;
let strategyDiffering = 0;
let placeboDiffering = 0;
let placeboStrategy = 0;
let controlDiffering = 0;
let perturbDiffering = 0;
const examples = [];
const transitionExamples = new Map();
const axisAttribution = new Map();
const byCell = new Map();
const byGame = new Map();
const amplitudes = [];

for (const position of positions) {
  const amplitude = priceSpreadOf(position);
  const withPrices = run(position, null);
  const withoutPrices = run(position, false);
  const withPlacebo = run(position, false, iterations, { amplitude });
  const control = run(position, null);
  const perturbed = perturb ? run(position, null, Math.max(1, iterations - 1)) : null;
  if (withPrices?.action == null || withoutPrices?.action == null) continue;
  compared += 1;
  amplitudes.push(amplitude);
  if (keyOf(control.action) !== keyOf(withPrices.action)) controlDiffering += 1;
  if (perturbed != null && keyOf(perturbed.action) !== keyOf(withPrices.action)) perturbDiffering += 1;

  const cellKey = `${position.heroId} > ${position.rivalId}`;
  const cell = byCell.get(cellKey) ?? { total: 0, flips: 0, strategy: 0, placebo: 0 };
  byCell.set(cellKey, cell);
  cell.total += 1;
  const game = byGame.get(position.game) ?? { total: 0, flips: 0 };
  byGame.set(position.game, game);
  game.total += 1;

  const onKind = describeIn(position, withPrices.action);
  const offKind = describeIn(position, withoutPrices.action);
  if (keyOf(withPrices.action) !== keyOf(withoutPrices.action)) {
    differing += 1;
    cell.flips += 1;
    game.flips += 1;
    const strategy = onKind !== offKind;
    if (strategy) {
      strategyDiffering += 1;
      cell.strategy += 1;
    }
    if (examples.length < 8) examples.push(`${position.heroId}: ${offKind} → ${onKind}`);
    // аудит направления: что именно изменилось (вид перехода), в какой позиции и **какой ценой** (§96.3,
    // §97.1): Δ по осям между выбранным под ценами и выбранным без цен состояниями
    const transition = `${offKind} → ${onKind}`;
    const transitionEntry = transitionExamples.get(transition) ?? { total: 0, examples: [], delta: {}, axes: {} };
    transitionEntry.total += 1;
    const delta = priceDeltaOf(position, withPrices.action, withoutPrices.action);
    if (delta != null) {
      for (const [name, value] of Object.entries(delta)) {
        transitionEntry.delta[name] = (transitionEntry.delta[name] ?? 0) + value;
      }
    }
    if (transitionEntry.examples.length < 4) {
      const parts =
        delta == null
          ? ''
          : '; Δ ' +
            Object.entries(delta)
              .filter(([, value]) => Math.abs(value) > 1e-9)
              .map(([name, value]) => `${name} ${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}`)
              .join(', ');
      transitionEntry.examples.push(
        `${position.heroId} vs ${position.rivalId}, шаг ${position.step}: ${contextOf(position)}${parts}`,
      );
    }
    transitionExamples.set(transition, transitionEntry);

    // **атрибуция по осям** (§97.1): выключаем по одной цене из пяти и смотрим, возвращается ли выбор
    // к «без цен». Это надёжнее Δ на корне: на корне цены часто равны (структурный ноль), а переворот
    // идёт через глубину поиска. Отмечаем оси, без которых решение совпало с выбором без цен.
    const explainedBy = [];
    for (const [name] of priceAxes) {
      const ablated = run(position, null, iterations, null, [name]);
      if (ablated?.action != null && keyOf(ablated.action) === keyOf(withoutPrices.action)) {
        explainedBy.push(name);
      }
    }
    if (explainedBy.length === 0) explainedBy.push('combination');
    for (const name of explainedBy) {
      axisAttribution.set(name, (axisAttribution.get(name) ?? 0) + 1);
      transitionEntry.axes[name] = (transitionEntry.axes[name] ?? 0) + 1;
    }
  }
  if (withPlacebo?.action != null && keyOf(withPlacebo.action) !== keyOf(withoutPrices.action)) {
    placeboDiffering += 1;
    cell.placebo += 1;
    if (describeIn(position, withPlacebo.action) !== offKind) placeboStrategy += 1;
  }
}

const share = value => ((value / Math.max(1, compared)) * 100).toFixed(1);
const shareOfFlips = value => ((value / Math.max(1, differing)) * 100).toFixed(1);
const meanAmplitude =
  amplitudes.length === 0 ? 0 : amplitudes.reduce((sum, value) => sum + value, 0) / amplitudes.length;

/** Кластерный бутстрэп по партиям: состояния внутри партии не независимы (§95.2). */
const boot = (() => {
  const entries = [...byGame.values()].filter(entry => entry.total > 0);
  if (entries.length < 2) return null;
  const values = [];
  for (let iteration = 0; iteration < 2000; iteration += 1) {
    let flips = 0;
    let total = 0;
    for (let pick = 0; pick < entries.length; pick += 1) {
      const entry = entries[Math.floor(Math.random() * entries.length)];
      flips += entry.flips;
      total += entry.total;
    }
    values.push((flips / Math.max(1, total)) * 100);
  }
  values.sort((a, b) => a - b);
  return {
    low: values[Math.floor(values.length * 0.025)],
    high: values[Math.floor(values.length * 0.975)],
    games: entries.length,
  };
})();

console.log(
  `итог: состояний ${compared}, итераций ${iterations}, контроль ${controlDiffering} (${share(controlDiffering)}%), ` +
    `цена меняет действие ${differing} (${share(differing)}%), из перевёрнутых другой дескриптор у ` +
    `${strategyDiffering} (${shareOfFlips(strategyDiffering)}%), placebo меняет ${placeboDiffering} ` +
    `(${share(placeboDiffering)}%, другой дескриптор ${placeboStrategy})` +
    (perturb ? `, контроль бюджета ${perturbDiffering} (${share(perturbDiffering)}%)` : ''),
);
if (boot != null) {
  console.log(
    `кластерный бутстрэп по партиям (${boot.games} партий): 95% интервал доли цены ${boot.low.toFixed(1)}–${boot.high.toFixed(1)}%`,
  );
}
console.log(
  `\nсостояний ${compared} (итераций ${iterations}, ${balanced ? 'по парам' : `партий ${games} по ${quota}`}, шаг отбора ${stepEvery}, политика ${policy})\n` +
    `контроль (та же рука дважды): ${controlDiffering} (${share(controlDiffering)}%)\n` +
    `цена: ${differing} (${share(differing)}%), другой дескриптор у ${strategyDiffering} (${shareOfFlips(strategyDiffering)}% от перевёрнутых)\n` +
    `placebo (средняя амплитуда ${meanAmplitude.toFixed(3)}): ${placeboDiffering} (${share(placeboDiffering)}%), другой дескриптор у ${placeboStrategy}`,
);
for (const example of examples) console.log(`  ${example}`);
if (transitionExamples.size > 0) {
  console.log(
    `\nнаправление переворота: вид перехода, позиции и Δцены по осям (для аудита §96.3, §97.1; из ${differing} переворотов):`,
  );
  for (const [transition, entry] of [...transitionExamples.entries()].sort((a, b) => b[1].total - a[1].total)) {
    const means = Object.entries(entry.delta ?? {})
      .map(([name, sum]) => [name, sum / Math.max(1, entry.total)])
      .filter(([, value]) => Math.abs(value) > 1e-9)
      .map(([name, value]) => `${name} ${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}`);
    const axes = Object.entries(entry.axes ?? {})
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => `${name} ${count}`);
    console.log(
      `  ${transition}: ${entry.total} из ${differing}` +
        (axes.length > 0 ? ` (оси: ${axes.join(', ')})` : '') +
        (means.length > 0 ? ` (среднее Δ: ${means.join(', ')})` : ''),
    );
    for (const example of entry.examples) console.log(`    ${example}`);
  }

  // отдельный разрез по цели: меняется ли роль цели (герой/помощник/тело) — самая стратегическая ось
  const targetKinds = [...transitionExamples.entries()].filter(([transition]) =>
    /(^| |→ )target:/.test(transition) || transition.startsWith('target:'),
  );
  const targetTotal = targetKinds.reduce((sum, [, entry]) => sum + entry.total, 0);
  console.log(`\nцель действия: ${targetTotal} переворотов из ${differing} меняют роль цели или уходят в/из неё`);
  for (const [transition, entry] of targetKinds.sort((a, b) => b[1].total - a[1].total)) {
    console.log(`  ${transition}: ${entry.total} из ${differing}`);
  }
}
if (axisAttribution.size > 0) {
  console.log(`\nатрибуция по осям (выключена одна из пяти цен; из ${differing} переворотов):`);
  for (const [name, count] of [...axisAttribution.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${name}: ${count}`);
  }
}

if (balanced) {
  console.log(
    `\nтаблица «мой герой × враг» (доля смены дескриптора; в скобках — состояний на ячейку; при ${quota} на ячейку это наводка, ±15 п.п.):`,
  );
  const rows = pool;
  for (const rowHero of rows) {
    const cells = rows.map(colHero => {
      if (rowHero === colHero) return '—';
      const cell = byCell.get(`${rowHero} > ${colHero}`);
      if (cell == null) return '—';
      return `${((cell.strategy / Math.max(1, cell.total)) * 100).toFixed(0)}% (${cell.total})`;
    });
    console.log(`  ${rowHero.padEnd(11)} ${cells.map(value => value.padStart(10)).join(' ')}`);
  }
} else {
  const pairRows = [...byCell.entries()]
    .map(([key, entry]) => ({ key, ...entry, share: (entry.flips / entry.total) * 100 }))
    .sort((a, b) => b.share - a.share);
  console.log(`\nпо парам (состояний ${pairRows.reduce((sum, row) => sum + row.total, 0)}):`);
  for (const row of pairRows) {
    console.log(
      `  ${row.key.padEnd(28)} ${row.total} сост. | перевёрнуто ${row.flips} (${row.share.toFixed(0)}%) | дескриптор ${row.strategy}`,
    );
  }
}
