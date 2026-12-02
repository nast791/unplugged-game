import { describe, expect, it } from 'vitest';
import { SET_HEALTH } from '#shared/actions/health.js';
import { SET_RESIGNED } from '#shared/actions/base.js';
import { finishedSides } from '#shared/facts/players.js';
import { matchResults } from '#shared/helpers/results.js';
import { createState, PHASES, player } from '../../fixtures/state.js';

const heroOf = (state, playerId) =>
  [...player(state, playerId).fighters, ...(player(state, playerId).lost ?? [])].find(
    fighter => fighter.type === 'hero',
  );

const statsOf = (state, playerId) => player(state, playerId).stats;

describe('счётчики партии (SET_HEALTH)', () => {
  it('урон пишется обоим: кто нанёс и кто получил', () => {
    const state = createState({ phase: PHASES.turn });
    SET_HEALTH(state, { fighterId: 'beta', delta: -4, playerId: '0' });

    expect(statsOf(state, '0').damageDealt).toBe(4);
    expect(statsOf(state, '1').damageTaken).toBe(4);
    expect(statsOf(state, '1').damageDealt).toBe(0);
  });

  it('урон сверх здоровья считается только снятым: остаток не уходит в минус', () => {
    const state = createState({ phase: PHASES.turn });
    player(state, '1').fighters[0].currentHp = 3;
    SET_HEALTH(state, { fighterId: 'beta', delta: -10, playerId: '0' });

    expect(statsOf(state, '0').damageDealt).toBe(3);
    expect(statsOf(state, '1').damageTaken).toBe(3);
  });

  it('лечение уроном не считается', () => {
    const state = createState({ phase: PHASES.turn });
    player(state, '1').fighters[0].currentHp = 5;
    SET_HEALTH(state, { fighterId: 'beta', delta: 3, playerId: '1' });

    expect(player(state, '0').stats?.damageDealt ?? 0).toBe(0);
    expect(player(state, '1').stats?.damageTaken ?? 0).toBe(0);
  });

  it('убийство героя: павший получает номер выбывания, убийца — счёт', () => {
    const state = createState({ phase: PHASES.turn });
    state.round = 4;
    player(state, '1').fighters[0].currentHp = 2;
    SET_HEALTH(state, { fighterId: 'beta', delta: -5, playerId: '0' });

    const fallen = heroOf(state, '1');
    expect(fallen.outSeq).toBe(1);
    expect(fallen.diedRound).toBe(4);
    expect(fallen.diedBy).toBe('0');
    expect(statsOf(state, '0').heroKills).toBe(1);
    expect(statsOf(state, '0').kills).toBe(1);
  });

  it('свита гибнет вместе с героем: каждый боец получает свой номер выбывания', () => {
    const state = createState({ phase: PHASES.turn });
    player(state, '0').fighters.find(fighter => fighter.id === 'alpha').currentHp = 1;
    SET_HEALTH(state, { fighterId: 'alpha', delta: -5, playerId: '1' });

    const lost = player(state, '0').lost ?? [];
    expect(lost.map(entry => entry.id)).toEqual(['alpha', 'pawn']);
    expect(lost.map(entry => entry.outSeq)).toEqual([1, 2]);
    // в счёт убийцы идут обе фигуры, а героев среди них один
    expect(statsOf(state, '1').kills).toBe(2);
    expect(statsOf(state, '1').heroKills).toBe(1);
  });
});

describe('счётчики партии (сдача)', () => {
  it('причина сдачи и номер выбывания остаются в состоянии', () => {
    const state = createState({ phase: PHASES.turn });
    SET_RESIGNED(state, { playerId: '1', reason: 'timeout' });

    expect(player(state, '1').resignReason).toBe('timeout');
    expect(player(state, '1').outSeq).toBe(1);
    expect(player(state, '1').resigned).toBe(true);
  });

  it('сдавшийся до расстановки: герой остаётся в сводке по heroId, а не прочерком', () => {
    const state = createState({ phase: PHASES.turn });
    player(state, '1').heroId = 'beta';
    SET_RESIGNED(state, { playerId: '1', reason: 'menu' });

    const loser = matchResults(state).players.find(entry => entry.playerId === '1');
    expect(loser.resigned).toBe(true);
    // фигур на поле нет, но паспорт героя остался: имя и арт клиент достаёт из пака по heroId
    expect(loser.heroId).toBe('beta');
    expect(loser.hp).toBe(0);
  });
});

describe('правило победителя, когда живых не осталось', () => {
  it('победа за тем, кто выбыл последним', () => {
    const state = createState({ phase: PHASES.turn });
    player(state, '1').fighters[0].currentHp = 1;
    player(state, '0').fighters.find(fighter => fighter.id === 'alpha').currentHp = 1;
    player(state, '0').fighters.find(fighter => fighter.id === 'pawn').currentHp = 1;

    // сначала гибнет герой второго места, потом первый — первым выбывшим победа не достаётся
    SET_HEALTH(state, { fighterId: 'beta', delta: -5, playerId: '0' });
    SET_HEALTH(state, { fighterId: 'alpha', delta: -5, playerId: '1' });

    expect(finishedSides(state)).toEqual({ finished: true, winner: '0' });
  });

  it('если смертей не было, побеждает сдавшийся последним', () => {
    const state = createState({ phase: PHASES.turn });
    SET_RESIGNED(state, { playerId: '1', reason: 'menu' });
    SET_RESIGNED(state, { playerId: '0', reason: 'menu' });

    expect(finishedSides(state)).toEqual({ finished: true, winner: '0' });
  });

  it('пока жив хоть один герой, победа достаётся живому, а не последнему выбывшему', () => {
    const state = createState({ phase: PHASES.turn });
    player(state, '1').fighters[0].currentHp = 1;
    SET_HEALTH(state, { fighterId: 'beta', delta: -5, playerId: '0' });

    expect(finishedSides(state)).toEqual({ finished: true, winner: '0' });
  });
});

describe('сводка партии (matchResults)', () => {
  it('отдаёт победителя, порядок выбывания и цифры по героям', () => {
    const state = createState({ phase: PHASES.gameEnd });
    state.round = 6;
    state.winner = '0';
    player(state, '1').fighters[0].currentHp = 1;
    SET_HEALTH(state, { fighterId: 'beta', delta: -5, playerId: '0' });

    const results = matchResults(state);
    const winner = results.players.find(entry => entry.playerId === '0');
    const loser = results.players.find(entry => entry.playerId === '1');

    expect(results.winner).toBe('0');
    expect(results.finished).toBe(true);
    expect(results.round).toBe(6);
    expect(results.lastOut).toBe('1');

    expect(winner.heroName).toBe('Alpha');
    expect(winner.alive).toBe(true);
    // у Beta было 1 hp, удар на 5 снял одно здоровье — урон сверх остатка не считается
    expect(winner.stats.damageDealt).toBe(1);
    expect(winner.stats.heroKills).toBe(1);

    expect(loser.alive).toBe(false);
    expect(loser.hp).toBe(0);
    expect(loser.diedRound).toBe(6);
    expect(loser.diedBy).toBe('0');
    expect(loser.stats.damageTaken).toBe(1);
    expect(loser.outSeq).toBe(1);
  });

  it('ничья порядка: у тех, кто ещё в партии, номер выбывания нулевой', () => {
    const state = createState({ phase: PHASES.turn });

    const results = matchResults(state);
    expect(results.finished).toBe(false);
    expect(results.players.every(entry => entry.outSeq === 0)).toBe(true);
    expect(results.players.every(entry => entry.alive)).toBe(true);
  });
});
