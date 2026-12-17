import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, fighter, PHASES, player } from '../../fixtures/state.js';

/**
 * «Немой приговор» (anubis_06) — гибрид 3 с меткой весов `scales`.
 * ПОСЛЕ БИТВЫ: почти пустая рука оппонента (2 карты или меньше) стоит его герою 4 урона.
 * Пока пелена активна, работают весы: помилование (чужое усиление не больше нашего) щитом уменьшает
 * боевой урон на 2 в защиту и разрешает перенести Анубиса или Амат на 2 клетки без прохода;
 * наказание (строго больше) бьёт участвовавшего в битве бойца оппонента на 3.
 * Тест проверяет порог руки, щит в защиту, окно переноса и удар наказания.
 */

const card = anubisCards.find(entry => entry.id === 'anubis_06');

/** Линия 1—2—3—4—5: весь лёд — земля в приговоре не участвует. */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3, 5], terrain: 'ice' },
    { id: 5, neighbors: [4], terrain: 'ice' },
  ],
};

const zone = cards => ({ visibility: [], cards });

const unit = (id, cell, hp, extra = {}) => ({
  ...fighter({
    id,
    name: id,
    type: 'hero',
    currentPosition: cell,
    currentHp: hp,
    move: 2,
    attackRange: 1,
  }),
  startHp: hp,
  ...extra,
});

const shroud = state => ({ id: 'shroud', group: 'shroud', name: 'Пелена', count: 1, state });

const slot = (id, name, order, fighters, handCards = [], extra = {}) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone(extra.deck ?? []),
  hand: zone(handCards),
  discard: zone(extra.discard ?? []),
  fighters,
  ...(extra.items ? { items: extra.items } : {}),
});

const betaDefense = (id, value, bonus = 1) => ({
  id,
  instanceId: `${id}_1`,
  title: id,
  type: 'defense',
  value,
  bonus,
  fighter: 'beta',
});

const betaAttack = (value, bonus = 1) => ({
  id: 'batk',
  instanceId: 'batk_1',
  title: 'batk',
  type: 'attack',
  value,
  bonus,
  fighter: 'beta',
});

/** Анубис (2) и Амат (5) с «Немым приговором» в руке, Бета на 3. */
const buildState = ({ shroudState = 'inactive', foeHand = [] } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        [unit('anubis', 2, 15, { attackRange: 2 }), unit('amat', 5, 8, { type: 'assistant' })],
        [{ ...card, instanceId: 'anubis_06_1' }],
        { items: [shroud(shroudState)] },
      ),
      slot('1', 'Бета', 2, [unit('beta', 3, 13)], foeHand),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Анубис бьёт «Немым приговором»; Бета защиты не выкладывает. */
const attack = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'anubis_06_1',
    playerId: '0',
  });
  return runAction(opened, { type: 'UI_OK', playerId: '1' });
};

/** Бета атакует, Анубис защищается «Немым приговором». */
const defend = state => {
  state.turn = { ...state.turn, playerId: '1', actedRound: ['1'] };
  const opened = runAction(state, { type: 'PICK', kind: 'card', id: 'batk_1', playerId: '1' });
  return runAction(opened, { type: 'PICK', kind: 'card', id: 'anubis_06_1', playerId: '0' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта anubis_06 «Немой приговор»', () => {
  it('описана правилами: приговор руке, щит в защиту, перенос и удар суда', () => {
    expect(card).toMatchObject({
      id: 'anubis_06',
      type: 'hybrid',
      value: 3,
      bonus: 2,
      quantity: 2,
      fighter: 'anubis',
      tags: ['scales'],
    });
    expect(card.rules.map(rule => rule.moment)).toEqual([
      'afterCombat',
      'duringCombat',
      'afterCombat',
      'afterCombat',
    ]);
    for (const rule of card.rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    expect(card.rules[0].when[1]).toEqual({
      fact: 'HAND',
      params: { of: '$enemy', max: 2 },
    });
    expect(card.rules[0].then).toEqual([
      { action: 'SET_HEALTH', fighterIds: '$enemyHero', delta: -4 },
    ]);
    // щит — прибавка к своему значению, только когда защищаешься
    expect(card.rules[1].when[3]).toEqual({ fact: 'COMBAT', params: { role: 'defender' } });
    expect(card.rules[1].then).toEqual([
      { action: 'SET_COMBAT', op: 'value', side: 'self', delta: 2 },
    ]);
    // перенос — окно на двоих, постановка без прохода
    expect(card.rules[2].then[0]).toMatchObject({
      action: 'SET_MOVEMENT',
      op: 'open',
      fighters: '$movers',
      budget: 2,
      optional: true,
      teleport: true,
      oneOf: true,
    });
    expect(card.rules[3].then).toEqual([
      { action: 'SET_HEALTH', fighterIds: '$foe', delta: -3 },
    ]);
  });

  it('пустая и почти пустая рука врага: 3 картой и 4 приговором, три карты — только 3', () => {
    const empty = attack(buildState({ foeHand: [] }));
    expect(empty.lastCombat.combatDamage).toBe(3);
    expect(fighterOf(empty, '1', 'beta').currentHp).toBe(6);

    const two = attack(
      buildState({ foeHand: [betaDefense('spare1', 2), betaDefense('spare2', 2)] }),
    );
    expect(fighterOf(two, '1', 'beta').currentHp).toBe(6);

    const three = attack(
      buildState({
        foeHand: [
          betaDefense('spare1', 2),
          betaDefense('spare2', 2),
          betaDefense('spare3', 2),
        ],
      }),
    );
    expect(fighterOf(three, '1', 'beta').currentHp).toBe(10);
  });

  it('помилование щитом: в защиту значение 3 + 2 = 5, урон 1 вместо 3', () => {
    const state = buildState({
      shroudState: 'active',
      foeHand: [betaAttack(6, 1), betaDefense('spare1', 2), betaDefense('spare2', 2)],
    });
    const after = defend(state);

    expect(after.lastCombat.attackValue).toBe(6);
    expect(after.lastCombat.defenseValue).toBe(5);
    expect(after.lastCombat.combatDamage).toBe(1);
    expect(fighterOf(after, '0', 'anubis').currentHp).toBe(14);
  });

  it('помилование двигает своих: окно на Анубиса или Амат без прохода', () => {
    const state = buildState({
      shroudState: 'active',
      // усиление защиты 1 не больше нашего 2, карт в руке после защиты — две
      foeHand: [betaDefense('bdef', 1, 1), betaDefense('spare1', 2), betaDefense('spare2', 2)],
    });
    const opened = runAction(state, {
      type: 'PICK',
      kind: 'card',
      id: 'anubis_06_1',
      playerId: '0',
    });
    const after = runAction(opened, { type: 'PICK', kind: 'card', id: 'bdef_1', playerId: '1' });

    expect(after.movement).toMatchObject({
      playerId: '0',
      fighters: ['anubis', 'amat'],
      budget: 2,
      optional: true,
      teleport: true,
      oneOf: true,
    });
    // окно переноса держит бой: он ещё не закрыт
    expect(after.combat ?? null).not.toBeNull();
  });

  it('наказание: чужое усиление 3 больше нашего 2 — боец оппонента получает 3 урона', () => {
    const state = buildState({
      shroudState: 'active',
      foeHand: [betaDefense('bdef', 1, 3), betaDefense('spare1', 2), betaDefense('spare2', 2)],
    });
    const opened = runAction(state, {
      type: 'PICK',
      kind: 'card',
      id: 'anubis_06_1',
      playerId: '0',
    });
    const after = runAction(opened, { type: 'PICK', kind: 'card', id: 'bdef_1', playerId: '1' });

    // 3 картой против 1 защиты = 2 урона, плюс 4 приговором (в руке осталось 2), плюс 3 от наказания
    expect(after.lastCombat.combatDamage).toBe(2);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(4);
  });
});
