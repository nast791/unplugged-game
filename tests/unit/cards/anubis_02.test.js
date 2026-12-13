import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, fighter, PHASES, player } from '../../fixtures/state.js';

/**
 * «Зыбучая западня» (anubis_02) — атака 5 с МГНОВЕННЫМ свойством: если боец оппонента из этой битвы
 * стоит на клетке пустыни, он получает дополнительно 2 урона. Урон идёт до расчёта чисел боя, поэтому
 * высокая карта защиты от него не спасает.
 * Тест проверяет: песок под врагом — +2 урона сверх карты, лёд — свойства нет, а карта защиты
 * (даже больше атаки) гасит только бой, но не свойство.
 */

const card = anubisCards.find(entry => entry.id === 'anubis_02');

/** Линия 1—2—3—4: 1—2 пустыня, 3—4 лёд. */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'desert' },
    { id: 2, neighbors: [1, 3], terrain: 'desert' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3], terrain: 'ice' },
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

const slot = (id, name, order, fighters, hand = []) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone([]),
  hand: zone(hand),
  discard: zone([]),
  fighters,
});

/** Карта защиты Беты: тип, число, усиление и привязка к её герою. */
const betaDefense = (id, value, bonus = 1) => ({
  id,
  instanceId: `${id}_1`,
  title: id,
  type: 'defense',
  value,
  bonus,
  fighter: 'beta',
});

/** Анубис на 2 с «Зыбучей западней», Бета — на `foeCell` (1 — песок, 3 — лёд). */
const buildState = ({ foeCell = 1, foeHand = [] } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        [unit('anubis', 2, 15, { attackRange: 2 })],
        [{ ...card, instanceId: 'anubis_02_1' }],
      ),
      slot('1', 'Бета', 2, [unit('beta', foeCell, 13)], foeHand),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Анубис бьёт «Зыбучей западней»; `defense` — карта Беты в защиту (без неё защита 0). */
const battle = (state, defense = null) => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'anubis_02_1',
    playerId: '0',
  });
  return defense == null
    ? runAction(opened, { type: 'UI_OK', playerId: '1' })
    : runAction(opened, { type: 'PICK', kind: 'card', id: defense, playerId: '1' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта anubis_02 «Зыбучая западня»', () => {
  it('описана правилами: МГНОВЕННО бьёт бойца из боя на 2 за песок под ним', () => {
    expect(card).toMatchObject({
      id: 'anubis_02',
      type: 'attack',
      value: 5,
      bonus: 3,
      quantity: 3,
      fighter: 'anubis',
    });
    expect(card.rules).toHaveLength(1);
    expect(card.rules[0].moment).toBe('immediately');
    expect(isMoment(card.rules[0].moment)).toBe(true);
    expect(card.hook).toBeUndefined();
    expect(card.rules[0].when).toEqual([
      { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
      { fact: 'FIGHTERS', params: { fighterIds: '$foe', terrain: 'desert' }, min: 1 },
    ]);
    expect(card.rules[0].then).toEqual([
      { action: 'SET_HEALTH', fighterIds: '$foe', delta: -2 },
    ]);
  });

  it('враг на песке получает 2 урона свойством и 5 картой: 13 − 7 = 6', () => {
    const after = battle(buildState({ foeCell: 1 }));

    expect(after.lastCombat.attackValue).toBe(5);
    expect(after.lastCombat.combatDamage).toBe(5);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(6);
  });

  it('враг на льду: свойства нет, только 5 урона картой', () => {
    const after = battle(buildState({ foeCell: 3 }));

    expect(after.lastCombat.attackValue).toBe(5);
    expect(after.lastCombat.combatDamage).toBe(5);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(8);
  });

  it('высокая защита гасит бой, но не свойство: песок всё равно отнимает 2', () => {
    // защита 7 больше атаки 5: бой не проходит, а 2 урона свойства уже нанесены
    const state = buildState({ foeCell: 1, foeHand: [betaDefense('bdef', 7)] });
    const after = battle(state, 'bdef_1');

    expect(after.lastCombat.defenseValue).toBe(7);
    expect(after.lastCombat.combatDamage).toBe(0);
    expect(after.lastCombat.winner).toBe('defender');
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(11);
  });
});
