import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runAction } from '#shared/publicApi.js';
import { createGameResponse } from '../../../server/create.js';
import { recordRealAction, startRealGame } from '../../../server/real-games.js';
import { loadRealRows } from '../../../bot/learn/real-games.js';
import { actionsFor, actorOf, pickWeighted } from '../../../bot/play/decide.js';

/**
 * Запись реальной партии и её чтение для обучения. Партию играет `random` (быстро, но по тем же
 * действиям движка), запись идёт через `startRealGame` + `recordRealAction`, затем `loadRealRows`
 * проигрывает записанное заново и делает те же позиции с подписью победителя.
 */
const body = {
  mapId: 'generated',
  mode: 'vs_ai',
  heroes: [
    { heroId: 'dorothy', team: 'A', order: 1, control: 'human', name: 'Игрок' },
    { heroId: 'anubis', team: 'B', order: 2, control: 'ai' },
  ],
};

const allHumanHotseat = {
  mapId: 'generated',
  mode: 'hotseat',
  heroes: [
    { heroId: 'dorothy', team: 'A', order: 1, control: 'human' },
    { heroId: 'anubis', team: 'B', order: 2, control: 'human' },
  ],
};

const ffa3 = {
  mapId: 'generated',
  mode: 'battle',
  heroes: [
    { heroId: 'dorothy', team: 'A', order: 1, control: 'human' },
    { heroId: 'anubis', team: 'B', order: 2, control: 'human' },
    { heroId: 'eva', team: 'C', order: 3, control: 'human' },
  ],
};

const ffa4 = {
  mapId: 'generated',
  mode: 'battle',
  heroes: [
    { heroId: 'dorothy', team: 'A', order: 1, control: 'human' },
    { heroId: 'anubis', team: 'B', order: 2, control: 'human' },
    { heroId: 'eva', team: 'C', order: 3, control: 'human' },
    { heroId: 'ifrit', team: 'D', order: 4, control: 'human' },
  ],
};

const team2v2 = {
  mapId: 'generated',
  mode: 'teams',
  heroes: [
    { heroId: 'dorothy', team: 'A', order: 1, control: 'human' },
    { heroId: 'anubis', team: 'B', order: 2, control: 'human' },
    { heroId: 'eva', team: 'A', order: 3, control: 'human' },
    { heroId: 'ifrit', team: 'B', order: 4, control: 'human' },
  ],
};

const lowHp = state => {
  for (const player of state.players ?? []) {
    for (const fighter of player.fighters ?? []) {
      fighter.startHp = 1;
      fighter.currentHp = 1;
    }
  }
};

const tempDirs = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'unplugged-real-games-'));
  tempDirs.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const playedGame = (dir, id, gameBody = body, { lowHp: quick = false } = {}) => {
  const { host: state } = createGameResponse(gameBody, { testId: id, testSeed: 17 });
  if (quick) lowHp(state);
  expect(startRealGame(state, { dir })).toBe(id);
  const rng = { value: 12345 };
  let current = state;
  let steps = 0;
  while (current.hook !== 'gameEnd' && current.winner == null && steps < 4000) {
    const actor = actorOf(current);
    if (actor == null) break;
    const action = { ...pickWeighted(rng, actionsFor(current, actor, { policy: 'random' })), playerId: String(actor) };
    const next = runAction(current, action);
    recordRealAction(id, action, next);
    current = next;
    steps += 1;
  }
  expect(current.hook === 'gameEnd' || current.winner != null).toBe(true);
  return { state, final: current, steps };
};

const recordOf = (dir, index = 0) =>
  readFileSync(join(dir, 'games.jsonl'), 'utf8').trim().split(/\r?\n/).map(JSON.parse)[index];

describe('запись и чтение реальных партий', () => {
  it('пишет старт, действия и победителя; имена не сохраняет', () => {
    const dir = tempDir();
    const { final, steps } = playedGame(dir, 'real_record_game');
    const lines = readFileSync(join(dir, 'games.jsonl'), 'utf8').trim().split(/\r?\n/);
    expect(lines).toHaveLength(1);
    const record = JSON.parse(lines[0]);
    expect(record.version).toBe(1);
    expect(record.format).toBe('ffa');
    expect(record.winner).toBe(String(final.winner));
    expect(record.actions).toHaveLength(steps);
    expect(record.actions[0].playerId).toBeTruthy();
    expect(record.dir).toBeUndefined();
    expect(record.initial.players.every(player => player.name === '')).toBe(true);
    expect(record.initial.settings.heroes.every(slot => slot.name === '')).toBe(true);
  });

  it('пишет all-human hotseat и читает его', () => {
    const dir = tempDir();
    playedGame(dir, 'real_hotseat_game', allHumanHotseat, { lowHp: true });
    const record = recordOf(dir);
    expect(record.format).toBe('ffa');
    const loaded = loadRealRows(dir, { sampleEvery: 1, actors: 'human' });
    expect(loaded.games).toBe(1);
    expect(loaded.used).toBe(1);
    expect(loaded.rows.length).toBeGreaterThan(0);
  });

  it('пишет FFA на 3 и 4 места, в том числе all-human', () => {
    for (const [id, gameBody] of [
      ['real_ffa3_game', ffa3],
      ['real_ffa4_game', ffa4],
    ]) {
      const dir = tempDir();
      playedGame(dir, id, gameBody, { lowHp: true });
      const record = recordOf(dir);
      expect(record.format).toBe('ffa');
      expect(record.initial.players).toHaveLength(gameBody.heroes.length);
      const loaded = loadRealRows(dir, {
        sampleEvery: 1,
        players: gameBody.heroes.length,
      });
      expect(loaded.games).toBe(1);
      expect(loaded.used).toBe(1);
      expect(loaded.rows.length).toBeGreaterThan(0);
    }
  });

  it('пишет команду 2×2 и помечает победу обоих союзников', () => {
    const dir = tempDir();
    const { final } = playedGame(dir, 'real_team_game', team2v2, { lowHp: true });
    const record = recordOf(dir);
    expect(record.format).toBe('teams_2v2');
    const loaded = loadRealRows(dir, { sampleEvery: 1, outcomes: 'all' });
    expect(loaded.games).toBe(1);
    expect(loaded.used).toBe(1);
    expect(loaded.rows.length).toBeGreaterThan(0);

    const won = loadRealRows(dir, { sampleEvery: 1, outcomes: 'won' });
    const lost = loadRealRows(dir, { sampleEvery: 1, outcomes: 'lost' });
    const winner = final.players.find(player => String(player.id) === String(final.winner));
    const winnerTeam = String(winner.team);
    const expectedWon = record.actions.filter(action => {
      const player = final.players.find(entry => String(entry.id) === String(action.playerId));
      return player != null && String(player.team) === winnerTeam;
    }).length;
    expect(won.rows.length).toBe(expectedWon);
    expect(won.rows.length + lost.rows.length).toBe(loaded.rows.length);
    expect(won.rows.length).toBeGreaterThan(0);
  });

  it('loadRealRows проигрывает запись и различает актёров', () => {
    const dir = tempDir();
    playedGame(dir, 'real_parse_game');
    const all = loadRealRows(dir, { sampleEvery: 1, actors: 'all' });
    const ai = loadRealRows(dir, { sampleEvery: 1, actors: 'ai' });
    expect(all.games).toBe(1);
    expect(all.used).toBe(1);
    expect(all.skipped).toBe(0);
    expect(all.rows.length).toBeGreaterThan(0);
    expect(ai.rows.length).toBeGreaterThan(0);
    expect(ai.rows.length).toBeLessThan(all.rows.length);
    expect(all.rows.every(row => row.source === 'real' && [0, 1].includes(row.label))).toBe(true);
    expect(all.rows[0].features.length).toBeGreaterThan(0);

    const won = loadRealRows(dir, { sampleEvery: 1, actors: 'all', outcomes: 'won' });
    const lost = loadRealRows(dir, { sampleEvery: 1, actors: 'all', outcomes: 'lost' });
    expect(won.rows.every(row => row.label === 1)).toBe(true);
    expect(lost.rows.every(row => row.label === 0)).toBe(true);
    expect(won.rows.length + lost.rows.length).toBe(all.rows.length);

    const future = loadRealRows(dir, { sampleEvery: 1, actors: 'all', since: '9999-01-01' });
    expect(future.rows).toHaveLength(0);
    expect(future.games).toBe(0);
    expect(future.filtered).toBe(1);
    expect(future.skipped).toBe(0);

    expect(all.lastSavedAt).toBeTruthy();
    const newer = loadRealRows(dir, { sampleEvery: 1, actors: 'all', after: '9999-01-01' });
    expect(newer.rows).toHaveLength(0);
    expect(newer.filtered).toBe(1);
    const older = loadRealRows(dir, { sampleEvery: 1, actors: 'all', after: '0000-01-01' });
    expect(older.rows.length).toBe(all.rows.length);

    const threePlayers = loadRealRows(dir, { sampleEvery: 1, actors: 'all', players: 3 });
    expect(threePlayers.rows).toHaveLength(0);
    expect(threePlayers.filtered).toBe(1);
    const duel = loadRealRows(dir, { sampleEvery: 1, actors: 'all', players: 2 });
    expect(duel.used).toBe(1);
    expect(duel.rows.length).toBe(all.rows.length);
  });
});
