#!/usr/bin/env node
/**
 * Командный замер 2×2: пары героев против пар, каждая пара играет одну серию сидов.
 * Запуск: `node bot/tools/team.js --matchup=anubis,dorothy:eva,ifrit --games=30 --workers=20`
 * (несколько `--matchup` за один прогон — серия по каждой паре; `--all` — полная матрица всех
 * непересекающихся составов из пула).
 *
 * Живой замер — политика `search` (как `matrix.js`): оба места каждой команды решают тем же
 * поиском, что в браузере. Параметры партии — `--map=generated`, `--max-steps=8000`.
 */
import { runTeamGamesParallel } from '../learn/parallel.js';
import { policyNames } from '../play/policy.js';
import { heroIds as poolHeroIds, heroName } from '../play/pool.js';
import { actionLine, percent, summarizeMetrics } from '../play/metrics.js';
import { plural, showReport } from './sweep.js';

const valuesArg = name =>
  process.argv
    .filter(value => value.startsWith(`--${name}=`))
    .map(value => value.slice(name.length + 3));

const stringArg = (name, fallback) => valuesArg(name).at(-1) ?? fallback;
const numberArg = (name, fallback) => {
  const found = valuesArg(name).at(-1);
  if (found == null) return fallback;
  const value = Number(found);
  return Number.isFinite(value) ? value : fallback;
};

const parseTeams = raw => {
  const [left, right, ...rest] = String(raw).split(':');
  if (rest.length > 0 || left == null || right == null) return { error: `формат ${raw}: нужны две команды через ":"` };
  const parseTeam = text =>
    text
      .split(',')
      .map(value => value.trim())
      .filter(Boolean);
  const teamA = parseTeam(left);
  const teamB = parseTeam(right);
  if (teamA.length !== 2 || teamB.length !== 2) {
    return { error: `пара "${raw}": в каждой команде должно быть по два героя` };
  }
  const heroes = [...teamA, ...teamB];
  const unknown = heroes.filter(heroId => !poolHeroIds.includes(heroId));
  if (unknown.length > 0) return { error: `неизвестные герои: ${unknown.join(', ')}` };
  if (new Set(heroes).size !== heroes.length) {
    return { error: `пара "${raw}": герои не должны повторяться` };
  }
  return { teamA, teamB };
};

const allMode = process.argv.some(value => value === '--all' || value === '--all=1');
const rawMatchups = valuesArg('matchup');
if (allMode && rawMatchups.length > 0) {
  console.error('--all и --matchup вместе не задаются');
  process.exit(1);
}
if (!allMode && rawMatchups.length === 0) {
  console.error('нужен --matchup=герой1,герой2:герой3,герой4 (можно повторять) или --all');
  process.exit(1);
}

/** Все составы по два героя из пула и все пары непересекающихся составов (4 разных героя). */
const compositionList = [];
for (let index = 0; index < poolHeroIds.length; index += 1) {
  for (let second = index + 1; second < poolHeroIds.length; second += 1) {
    compositionList.push([poolHeroIds[index], poolHeroIds[second]]);
  }
}
const compositionKey = team => [...team].sort().join('+');
const compositionLabel = team =>
  poolHeroIds.filter(heroId => team.includes(heroId)).map(heroName).join(' + ');

const matchups = [];
if (allMode) {
  for (let left = 0; left < compositionList.length; left += 1) {
    for (let right = left + 1; right < compositionList.length; right += 1) {
      const teamA = compositionList[left];
      const teamB = compositionList[right];
      if (new Set([...teamA, ...teamB]).size !== 4) continue;
      matchups.push({
        raw: `${teamA.join(',')}:${teamB.join(',')}`,
        teamA,
        teamB,
      });
    }
  }
} else {
  for (const raw of rawMatchups) {
    const parsed = parseTeams(raw);
    if (parsed.error) {
      console.error(parsed.error);
      process.exit(1);
    }
    matchups.push({ raw, ...parsed });
  }
}

const games = Math.max(1, Math.trunc(numberArg('games', 30)));
const from = Math.trunc(numberArg('from', 1));
const workers = Math.max(0, Math.trunc(numberArg('workers', 0)));
const mapId = stringArg('map', 'generated');
const maxSteps = numberArg('max-steps', undefined);
const policy = stringArg('policy', 'search');
const policyBRaw = stringArg('policy-b', null);
const policyB = policyBRaw == null ? null : policyBRaw;
for (const value of [policy, policyB].filter(Boolean)) {
  if (!policyNames.includes(value)) {
    console.error(`неизвестная политика "${value}" (нужны ${policyNames.join(' | ')})`);
    process.exit(1);
  }
}

const seeds = Array.from({ length: games }, (_, index) => from + index);
const specs = matchups.flatMap(matchup =>
  seeds.map(seed => ({
    seed,
    teamA: matchup.teamA,
    teamB: matchup.teamB,
    mapId,
    maxSteps,
    policy,
    policyB,
  })),
);

const started = Date.now();
console.log(
  `командный замер 2×2: матчей ${matchups.length}, по ${plural(games, ['партии', 'партиям', 'партиям'])} ` +
    `на пару (сиды ${seeds[0]}…${seeds[seeds.length - 1]}), политика ${policy}` +
    `${policyB ? ` против ${policyB}` : ''}, воркеров ${workers || 'авто'}`,
);
const reports = await runTeamGamesParallel(specs, { workers });

const FAILING = ['crash', 'deadlock', 'invalid', 'noop', 'timeout', 'stuck'];

const compositionOfSide = (report, side) => {
  const heroIds = (report.state?.players ?? [])
    .filter(player => player.team === side)
    .map(player => String(player.heroId ?? player.id))
    .sort();
  const matches = team =>
    team.length === heroIds.length && team.every(heroId => heroIds.includes(heroId));
  if (matches(report.teamA ?? [])) return 'A';
  if (matches(report.teamB ?? [])) return 'B';
  return null;
};

const printHeroTable = stats => {
  console.log('герой        партий побед винрейт длина урон(нан/пол) покрытие действия');
  for (const heroId of poolHeroIds.filter(id => stats.heroes[id])) {
    const row = stats.heroes[heroId];
    console.log(
      `${heroName(heroId).padEnd(12)} ${String(row.games).padStart(6)} ` +
        `${String(row.wins).padStart(5)} ${String(percent(row.wins, row.games)).padStart(6)}% ` +
        `${String(Math.round(row.steps / row.games)).padStart(5)} ` +
        `${(row.dealt / row.games).toFixed(1).padStart(6)}/${(row.taken / row.games).toFixed(1)} ` +
        `${String(row.played.size).padStart(4)}/${String(row.deck.length).padEnd(4)} ` +
        `${actionLine(row.actions)}`,
    );
  }
};

const allReports = [];
const matchupResults = [];
for (const [index, matchup] of matchups.entries()) {
  const own = reports.slice(index * games, (index + 1) * games);
  allReports.push(...own);
  const finished = own.filter(report => report.status === 'finished');
  const wins = { A: 0, B: 0 };
  for (const report of finished) {
    const winner = (report.state?.players ?? []).find(
      player => String(player.id) === String(report.state.winner),
    );
    const key = compositionOfSide(report, winner?.team);
    if (key) wins[key] += 1;
  }

  const stats = summarizeMetrics(own);
  const labelA = matchup.teamA.map(heroName).join(' + ');
  const labelB = matchup.teamB.map(heroName).join(' + ');
  matchupResults.push({
    ...matchup,
    own,
    finished,
    wins,
    stats,
    labelA,
    labelB,
  });
  if (allMode) continue;
  console.log(`\n## ${labelA} против ${labelB}`);
  console.log(
    `до конца ${finished.length} из ${own.length}; побед: ${labelA} — ${wins.A} ` +
      `(${percent(wins.A, finished.length)}%), ${labelB} — ${wins.B} ` +
      `(${percent(wins.B, finished.length)}%)`,
  );
  printHeroTable(stats);
}

if (allMode) {
  const compositionStats = new Map(
    compositionList.map(team => [
      compositionKey(team),
      { team, games: 0, wins: 0, label: compositionLabel(team) },
    ]),
  );
  const cells = new Map();
  for (const result of matchupResults) {
    const keyA = compositionKey(result.teamA);
    const keyB = compositionKey(result.teamB);
    const finished = result.finished.length;
    const leftStat = compositionStats.get(keyA);
    const rightStat = compositionStats.get(keyB);
    leftStat.games += finished;
    leftStat.wins += result.wins.A;
    rightStat.games += finished;
    rightStat.wins += result.wins.B;
    cells.set(`${keyA}|${keyB}`, {
      a: keyA,
      b: keyB,
      finished,
      winsA: result.wins.A,
      winsB: result.wins.B,
    });
    cells.set(`${keyB}|${keyA}`, {
      a: keyA,
      b: keyB,
      finished,
      winsA: result.wins.A,
      winsB: result.wins.B,
    });
  }

  const codes = compositionList.map(team => ({
    key: compositionKey(team),
    code: poolHeroIds
      .filter(heroId => team.includes(heroId))
      .map(heroId => heroName(heroId).slice(0, 3))
      .join('+'),
  }));
  const codeOf = key => codes.find(entry => entry.key === key)?.code ?? key;

  console.log('\n## Команды: винрейт состава против всех своих непересекающихся соперников');
  console.log('состав                 партий побед винрейт');
  for (const team of compositionList) {
    const row = compositionStats.get(compositionKey(team));
    console.log(
      `${row.label.padEnd(22)} ${String(row.games).padStart(6)} ${String(row.wins).padStart(5)} ` +
        `${String(percent(row.wins, row.games)).padStart(6)}%`,
    );
  }

  console.log(
    `\n## Матрица составов (винрейт строки в ${plural(games, ['партии', 'партиях', 'партиях'])}, «—» — составы пересекаются)`,
  );
  console.log(`${'состав'.padEnd(10)} ${codes.map(entry => entry.code.padStart(8)).join(' ')}`);
  for (const row of codes) {
    const cellsLine = codes.map(column => {
      const cell = cells.get(`${row.key}|${column.key}`);
      if (cell == null) return '—'.padStart(8);
      const wins = row.key === cell.a ? cell.winsA : cell.winsB;
      return `${percent(wins, cell.finished)}%`.padStart(8);
    });
    console.log(`${row.code.padEnd(10)} ${cellsLine.join(' ')}`);
  }
}

if (matchups.length > 1) {
  console.log('\n## Все пары вместе: по героям');
  printHeroTable(summarizeMetrics(allReports));
}

const summary = allReports.reduce((acc, report) => {
  acc[report.status] = (acc[report.status] ?? 0) + 1;
  return acc;
}, {});
console.log(
  `\nвсего партий до конца: ${summary.finished ?? 0}, не завершились: ${summary.stuck ?? 0}, ` +
    `падений: ${summary.crash ?? 0}, тупиков: ${summary.deadlock ?? 0}, ` +
    `нарушений инварианта: ${summary.invalid ?? 0}, пустых действий: ${summary.noop ?? 0}, ` +
    `таймаутов: ${summary.timeout ?? 0}`,
);
console.log(`время: ${((Date.now() - started) / 1000).toFixed(1)} с`);

const failures = allReports.filter(report => FAILING.includes(report.status));
for (const report of failures.slice(0, 10)) {
  console.log(`\n${showReport(report)}`);
}
if (failures.length > 0) {
  console.error(`\nнаходок ${failures.length}: прогон не прошёл`);
  process.exit(1);
}
console.log('находок нет: командные партии дошли до конца без падений и тупиков');
