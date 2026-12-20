#!/usr/bin/env node
/**
 * Эволюционный цикл генома: мутации чемпиона → фитнес поиском против замороженных соперников →
 * отбор по **парной** дельте на одних сидах → новый чемпион. Следующее поколение мутирует уже его.
 *
 * Один запуск — один герой (или одно тело):
 *   node bot/learn/evolve.js --hero=anubis --versus=all --games=100 --pop=4 --genes=8 --generations=3
 *
 * Фитнес — `search` с бюджетом `--time` (по умолчанию 400 мс, как в браузере): обе стороны играют
 * поиском, у кандидата оверрайд его генома (`setBotGenome`), у соперников — их чемпионские файлы из
 * каталога результата, если они есть, иначе проектные наборы. Базовая точка — текущий чемпион на тех же
 * сидах; дельта считается по парам (каждый сид/соперник — та же клетка), порог — Бонферрони для
 * `--alpha` (по умолчанию 0.05); `--threshold=<t>` задаёт порог вручную. `--min-delta=<п.п.>` отбирает по
 * размеру эффекта без t-порога (например, +5 п.п. — `--min-delta=5`). Принимается только лучший
 * кандидат, иначе цикл останавливается.
 *
 * Чемпион и история лежат в `.data/evolution/`: JSON с полным набором и силуэтом замеров и
 * `<имя>.history.jsonl` со строками поколений. `--dry-run` считает и печатает, ничего не записывая.
 * `--champion=<файл>` берёт стартовый набор, `--out=<файл>` задаёт куда писать; без них старт — текущий
 * набор героя/тела, а файл — `.data/evolution/<герой>.json` (`body-<группа>.json` для тела).
 * `--max-steps` (4000) и `--game-timeout` (180 с) ограничивают одну партию: затянувшийся ген за 400 мс
 * иначе может съесть 26 минут и задержать всю сотню; таймаут считается незавершённой партией.
 *
 * Почему не CMA-ES: по `.docs/bot-genes/genes-design.md` §16 полный CMA-ES на 40 измерениях — месяцы;
 * здесь блок из 8–10 генов, шаг 0.85–1.15 и отбор лучшего, статистика — парная дельта.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { heroes } from '../../server/content/index.js';
import { BODY_GENES, BODY_KEYS, HERO_KEYS, genomeProblems } from '../play/genome.js';
import { GENOME_HEROES, HERO_GENES } from '../play/policy.js';
import { defaultWorkers, runGenomeGames } from './parallel.js';
import {
  MUTATION,
  accepted,
  acceptedDelta,
  makeRng,
  mutateGenome,
  pairedDelta,
  thresholdFor,
} from './evolution.js';
import { numberArg, stringArg } from './args.js';

const arg = (name, fallback) => stringArg(name, fallback);
const argNumber = (name, fallback) => numberArg(name, fallback);

/** Владелец тела по пакaм героев: группа ассистента → герой, которым это тело играется. */
const bodyOwners = new Map();
for (const [heroId, pack] of Object.entries(heroes)) {
  for (const assistant of pack?.assistants ?? []) {
    const group = String(assistant?.id ?? '');
    if (group) bodyOwners.set(group, heroId);
  }
}

const fail = message => {
  console.error(`evolve: ${message}`);
  process.exit(1);
};

const bodyArg = arg('body', null);
const heroArg = arg('hero', null);
const versusArg = arg('versus', 'all');
const games = Math.max(2, argNumber('games', 100));
const from = Math.max(1, argNumber('from', 1));
const timeMs = Math.max(1, argNumber('time', 400));
const generations = Math.max(1, argNumber('generations', 3));
const population = Math.max(1, argNumber('pop', 4));
const geneCount = Math.max(1, argNumber('genes', 8));
const keysArg = arg('keys', null)?.trim() || null;
const workerCount = Math.max(0, argNumber('workers', defaultWorkers()));
const rngSeed = Math.max(1, argNumber('seed', 1));
const alpha = argNumber('alpha', 0.05);
const thresholdArg = arg('threshold', null);
const minDeltaArg = arg('min-delta', null);
const minDelta = minDeltaArg == null ? null : Number(minDeltaArg) / 100;
const gameTimeLimitMs = Math.max(0, argNumber('game-timeout', 180000));
const maxSteps = Math.max(100, argNumber('max-steps', 4000));
const wide = process.argv.includes('--wide');
const dryRun = process.argv.includes('--dry-run');
const outArg = arg('out', null);
const championArg = arg('champion', null);
const scale = wide ? MUTATION.broad : MUTATION.scale;

if (Object.keys(process.env).some(name => name.startsWith('BOT_GENE_'))) {
  fail('в окружении есть BOT_GENE_*: они перекроют геном кандидата. Сбросьте их перед эволюцией.');
}
if (bodyArg == null && heroArg == null) {
  fail('нужен --hero=<id> (или --body=<группа>); герои: ' + GENOME_HEROES.join(', '));
}
if (minDeltaArg != null && !Number.isFinite(minDelta)) {
  fail('--min-delta должен быть числом в процентных пунктах, например --min-delta=5');
}
if (minDelta != null && thresholdArg != null) {
  fail('--min-delta и --threshold взаимоисключающие: выберите эффект или значимость');
}
if (keysArg != null && geneCount !== 8) {
  console.warn('evolve: --keys задан, --genes не используется');
}

let targetKind;
let targetId;
let targetHero;
let targetKeys;
let targetKey;
let seedGenes;
let defaultOut;
if (bodyArg != null) {
  const group = String(bodyArg).trim();
  if (!(group in BODY_GENES)) fail(`нет набора тела «${group}»; есть: ${Object.keys(BODY_GENES).join(', ')}`);
  const owner = bodyOwners.get(group);
  if (owner == null) fail(`не нашёл героя-владельца тела «${group}»`);
  if (heroArg != null && String(heroArg).trim() !== owner) {
    fail(`тело «${group}» принадлежит герою «${owner}», а указан «${heroArg}»`);
  }
  targetKind = 'body';
  targetId = group;
  targetHero = owner;
  targetKeys = BODY_KEYS;
  targetKey = `body:${group}`;
  seedGenes = BODY_GENES[group];
  defaultOut = `.data/evolution/body-${group}.json`;
} else {
  const heroId = String(heroArg).trim();
  if (!GENOME_HEROES.includes(heroId)) {
    fail(`нет набора героя «${heroId}»; есть: ${GENOME_HEROES.join(', ')}`);
  }
  targetKind = 'hero';
  targetId = heroId;
  targetHero = heroId;
  targetKeys = HERO_KEYS;
  targetKey = heroId;
  seedGenes = HERO_GENES[heroId];
  defaultOut = `.data/evolution/${heroId}.json`;
}

const requested = String(versusArg)
  .split(',')
  .map(value => value.trim())
  .filter(Boolean);
const opponents =
  requested.length === 1 && requested[0] === 'all'
    ? GENOME_HEROES.filter(id => id !== targetHero)
    : [...new Set(requested)];
if (opponents.length === 0) fail('список соперников пуст');
for (const id of opponents) {
  if (!GENOME_HEROES.includes(id)) fail(`неизвестный соперник «${id}»`);
  if (id === targetHero) fail(`нельзя эволюционировать против самого себя (${targetHero})`);
}

const outPath = outArg ?? championArg ?? defaultOut;
const championPath = championArg ?? outPath;
const championDir = dirname(resolve(outPath));

const readGenome = (path, keys, label) => {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  if (data?.genes == null) throw new Error(`${label}: в файле нет genes`);
  const problems = genomeProblems(data.genes, keys);
  if (problems.length > 0) throw new Error(`${label}: ${problems.join('; ')}`);
  return data;
};

let champion = { ...seedGenes };
let championSeed = { ...seedGenes };
if (existsSync(championPath)) {
  let data;
  try {
    data = readGenome(championPath, targetKeys, championPath);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  if (data.target != null) {
    if (String(data.target.kind ?? '') !== targetKind || String(data.target.id ?? '') !== targetId) {
      fail(`${championPath}: чемпион другого объекта (${data.target.kind}:${data.target.id})`);
    }
  }
  champion = { ...data.genes };
  if (data.seedGenes != null && genomeProblems(data.seedGenes, targetKeys).length === 0) {
    championSeed = { ...data.seedGenes };
  }
}
if (genomeProblems(seedGenes, targetKeys).length > 0) {
  fail(`проектный набор ${targetKind}:${targetId} неполный`);
}

/**
 * Соперники играют своими чемпионскими наборами, если файлы лежат рядом с результатом; иначе —
 * проектными. Для тела владелец-герой тоже берёт свой чемпионский файл, если он есть.
 */
const baseGenomes = {};
const readOpponent = (heroId, label) => {
  const path = join(championDir, `${heroId}.json`);
  if (!existsSync(path)) return null;
  try {
    const data = readGenome(path, HERO_KEYS, path);
    return data.genes;
  } catch (error) {
    console.warn(`evolve: ${label} ${heroId}: ${error instanceof Error ? error.message : error} — беру проектный набор`);
    return null;
  }
};
for (const heroId of opponents) {
  const genes = readOpponent(heroId, 'чемпион соперника');
  if (genes != null) baseGenomes[heroId] = genes;
}
if (targetKind === 'body') {
  const ownerGenes = readOpponent(targetHero, 'чемпион владельца');
  if (ownerGenes != null) baseGenomes[targetHero] = ownerGenes;
}

const specBase = Array.from({ length: games }, (_, index) => {
  const opponent = opponents[index % opponents.length];
  return {
    seed: from + Math.floor(index / opponents.length),
    heroA: targetHero,
    heroB: opponent,
    policy: 'search',
    policyB: 'search',
    maxSteps,
    timeLimitMs: gameTimeLimitMs,
  };
});
const specsWith = genes =>
  specBase.map(spec => ({ ...spec, genomes: { ...baseGenomes, [targetKey]: genes } }));

const outcomeOf = result => {
  if (result?.status !== 'finished' || result.winner == null) return null;
  return String(result.winner) === String(targetHero) ? 1 : 0;
};

const evaluate = async genes => {
  const results = await runGenomeGames(specsWith(genes), { workers: workerCount });
  const outcomes = results.map(outcomeOf);
  const finished = outcomes.filter(value => value != null).length;
  const wins = outcomes.reduce((sum, value) => sum + (value === 1 ? 1 : 0), 0);
  return {
    outcomes,
    games: specBase.length,
    finished,
    wins,
    invalid: results.filter(result => result?.status !== 'finished').length,
    rate: finished > 0 ? wins / finished : 0,
  };
};

const threshold =
  minDelta != null
    ? null
    : thresholdArg != null && Number.isFinite(Number(thresholdArg))
      ? Number(thresholdArg)
      : thresholdFor(population, alpha);
const thresholdLabel =
  minDelta != null
    ? `Δ ≥ +${(minDelta * 100).toFixed(1)} п.п.`
    : `${threshold.toFixed(2)}σ`;
const historyPath = join(championDir, `${basename(outPath, '.json')}.history.jsonl`);
const saveChampion = fitness => {
  if (dryRun) return;
  mkdirSync(dirname(resolve(outPath)), { recursive: true });
  const record = {
    version: 1,
    updatedAt: new Date().toISOString(),
    target: { kind: targetKind, id: targetId, hero: targetHero },
    genes: champion,
    seedGenes: championSeed,
    fitness,
    mutation: {
      population,
      genes: keysArg ?? geneCount,
      scale,
      seed: rngSeed,
      alpha,
      threshold,
      minDelta,
    },
  };
  writeFileSync(outPath, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
};
const history = line => {
  if (dryRun) return;
  mkdirSync(dirname(resolve(historyPath)), { recursive: true });
  appendFileSync(historyPath, `${JSON.stringify(line)}\n`, 'utf8');
};

process.env.SEARCH_TIME = String(timeMs);
const started = Date.now();
const label = `${targetKind}:${targetId}${targetKind === 'body' ? ` (герой ${targetHero})` : ''}`;
console.log(
  `эволюция ${label}: соперники ${opponents.join(', ')}, ${games} партий на кандидата ` +
    `(сиды ${from}…${from + Math.ceil(games / opponents.length) - 1}), поиск ${timeMs} мс, ` +
    `поколений ${generations}, популяция ${population}, генов ${keysArg ?? geneCount}` +
    `${wide ? ' (широкий шаг)' : ''}, воркеров ${workerCount > 0 ? workerCount : defaultWorkers()}, ` +
    `лимит партии ${maxSteps} шагов${gameTimeLimitMs > 0 ? `/${Math.round(gameTimeLimitMs / 1000)} с` : ''}, ` +
    `порог ${thresholdLabel}${dryRun ? ', dry-run' : ''}`,
);
if (Object.keys(baseGenomes).length > 0) {
  console.log(`чемпионские наборы соперников: ${Object.keys(baseGenomes).join(', ')}`);
}

let baseline = await evaluate(champion);
console.log(
  `базовая точка: ${baseline.wins}/${baseline.finished} (${(baseline.rate * 100).toFixed(1)}%), ` +
    `недоиграно ${baseline.invalid}`,
);
if (baseline.finished === 0) {
  fail('базовая точка не завершила ни одной партии — проверьте --versus, --games и лимит партии');
}

const rng = makeRng(rngSeed);
const mutationOptions = {
  keys: keysArg,
  count: geneCount,
  scale,
  zeroRate: MUTATION.zero,
  turnOn: MUTATION.turnOn,
  linkRate: MUTATION.link,
};
const fitnessOf = (evaluation, generation) => ({
  generation,
  games: evaluation.games,
  finished: evaluation.finished,
  wins: evaluation.wins,
  rate: Math.round(evaluation.rate * 10000) / 10000,
  versus: opponents,
  from,
  timeMs,
  evaluatedAt: new Date().toISOString(),
});
let acceptedGeneration = 0;

for (let generation = 1; generation <= generations; generation += 1) {
  const candidates = [];
  for (let index = 0; index < population; index += 1) {
    let mutant = null;
    for (let attempt = 0; attempt < 8 && mutant == null; attempt += 1) {
      const candidate = mutateGenome(champion, championSeed, rng, mutationOptions);
      if (candidate.changed) mutant = candidate;
    }
    if (mutant == null) {
      console.warn(`evolve: кандидат ${index + 1} не изменился за 8 попыток — пропускаю`);
      continue;
    }
    candidates.push({ index: index + 1, ...mutant });
  }
  if (candidates.length === 0) {
    console.warn('evolve: все кандидаты совпали с чемпионом — останавливаюсь');
    break;
  }

  const evaluated = [];
  for (const candidate of candidates) {
    const evaluation = await evaluate(candidate.genes);
    const stats = pairedDelta(baseline.outcomes, evaluation.outcomes);
    evaluated.push({ ...candidate, evaluation, stats });
    const tText = Number.isFinite(stats.t) ? stats.t.toFixed(2) : '∞';
    console.log(
      `  поколение ${generation}, кандидат ${candidate.index}: ` +
        `Δ ${(stats.mean * 100).toFixed(1)} п.п. (${evaluation.wins}/${evaluation.finished}), ` +
        `t=${tText}, пар ${stats.n}, ключи ${candidate.mutations.map(entry => entry.key).join(', ')}` +
        (evaluation.invalid > 0 ? `, недоиграно ${evaluation.invalid}` : ''),
    );
  }

  const ranked = [...evaluated].sort(
    (left, right) =>
      right.stats.mean - left.stats.mean ||
      (Number.isFinite(right.stats.t) ? right.stats.t : 1e9) -
        (Number.isFinite(left.stats.t) ? left.stats.t : 1e9),
  );
  const best = ranked[0];
  const take = minDelta != null ? acceptedDelta(best.stats, minDelta) : accepted(best.stats, threshold);
  console.log(
    `поколение ${generation}: лучший Δ ${(best.stats.mean * 100).toFixed(1)} п.п. при условии ` +
      `${thresholdLabel} → ${take ? 'принят' : 'не принят'}`,
  );
  history({
    generation,
    at: new Date().toISOString(),
    base: { wins: baseline.wins, finished: baseline.finished, rate: baseline.rate },
    threshold,
    minDelta,
    candidates: evaluated.map(entry => ({
      index: entry.index,
      mutations: entry.mutations,
      delta: entry.stats.mean,
      t: Number.isFinite(entry.stats.t) ? entry.stats.t : null,
      n: entry.stats.n,
      up: entry.stats.up,
      down: entry.stats.down,
      wins: entry.evaluation.wins,
      finished: entry.evaluation.finished,
      invalid: entry.evaluation.invalid,
      accepted:
        minDelta != null
          ? acceptedDelta(entry.stats, minDelta)
          : accepted(entry.stats, threshold),
    })),
    accepted: take,
    best: {
      index: best.index,
      mutations: best.mutations,
      delta: best.stats.mean,
      t: Number.isFinite(best.stats.t) ? best.stats.t : null,
    },
  });
  if (!take) break;

  champion = { ...best.genes };
  baseline = best.evaluation;
  acceptedGeneration = generation;
  saveChampion(fitnessOf(baseline, generation));
  console.log(`чемпион обновлён: ${best.mutations.map(entry => `${entry.key} ${entry.from}→${entry.to}`).join(', ')}`);
}

saveChampion(fitnessOf(baseline, acceptedGeneration));
const elapsed = ((Date.now() - started) / 1000).toFixed(0);
console.log(
  `готово за ${elapsed} с: поколения ${acceptedGeneration}/${generations}, побед ` +
    `${baseline.wins}/${baseline.finished}; файл ${dryRun ? '(dry-run)' : outPath}`,
);
if (!dryRun) console.log(`история: ${historyPath}`);
