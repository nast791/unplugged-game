import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import ifritCards from '../../../server/content/heroes/ifrit/cards.js';
import { createState, fighter, PHASES, player } from '../../fixtures/state.js';

const card = ifritCards.find(entry => entry.id === 'ifrit_07');

/** Линия 1—2—3—4: Ифрит на 1, Бета на 2, живые духи вне её дальности на 4. */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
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

const spirit = index =>
  unit(`ash_${index}`, 4, 1, { name: `Дух ${index}`, type: 'assistant', group: 'ash' });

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

const betaAttack = value => ({
  id: 'beta_atk',
  instanceId: 'beta_atk_1',
  title: 'Атака Беты',
  type: 'attack',
  value,
  bonus: 1,
  fighter: 'any',
});

/**
 * У Ифрита `alive` живых духов; остальные лежат в `lost`. Бета атакует картой `attackValue`,
 * Ифрит защищается «Дымной завесой».
 */
const buildState = ({ alive = 3, attackValue = 5 } = {}) => {
  const state = createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ифрит',
        1,
        [
          unit('ifrit', 1, 15, { attackRange: 3 }),
          ...Array.from({ length: alive }, (_, index) => spirit(index + 1)),
        ],
        [{ ...card, instanceId: 'ifrit_07_1' }],
      ),
      slot('1', 'Бета', 2, [unit('beta', 2, 14)], [betaAttack(attackValue)]),
    ],
    turn: { index: 1, playerId: '1', actedRound: ['1'] },
    _enteredHooks: { gameStart: true, turn: true },
  });
  player(state, '0').lost = Array.from({ length: 3 - alive }, (_, index) => {
    const dead = spirit(alive + index + 1);
    return { ...dead, currentHp: 0, currentPosition: null };
  });
  return state;
};

const fight = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'beta_atk_1',
    playerId: '1',
  });
  return runAction(opened, { type: 'PICK', kind: 'card', id: 'ifrit_07_1', playerId: '0' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта ifrit_07 «Дымная завеса»', () => {
  it('описана правилами: три ветки по числу мёртвых духов', () => {
    expect(card.text).toBe(
      'ВО ВРЕМЯ БИТВЫ: Уменьшите значение карты противника в этой битве на число мёртвых Пепельных духов, но не ниже 0.',
    );
    expect(card.rules).toHaveLength(3);
    for (const rule of card.rules) {
      expect(rule.moment).toBe('duringCombat');
      expect(isMoment(rule.moment)).toBe(true);
    }
    expect(card.hook).toBeUndefined();
    expect(card).toMatchObject({
      type: 'hybrid',
      value: 2,
      bonus: 2,
      quantity: 2,
      fighter: 'any',
    });
    expect(card.rules[0].when[0]).toMatchObject({
      fact: 'FIGHTERS',
      params: { side: 'self', group: 'ash', min: 0, max: 0 },
    });
    expect(card.rules.map(rule => rule.then[0])).toEqual([
      { action: 'SET_COMBAT', op: 'value', side: 'opponent', delta: -3, floor: 0 },
      { action: 'SET_COMBAT', op: 'value', side: 'opponent', delta: -2, floor: 0 },
      { action: 'SET_COMBAT', op: 'value', side: 'opponent', delta: -1, floor: 0 },
    ]);
    expect(card.text).not.toContain('сбрасывает');
  });

  it('значение атаки Беты падает на число мёртвых духов', () => {
    const cases = [
      { alive: 3, attack: 5, damage: 3 },
      { alive: 2, attack: 4, damage: 2 },
      { alive: 1, attack: 3, damage: 1 },
      { alive: 0, attack: 2, damage: 0 },
    ];

    for (const entry of cases) {
      const after = fight(buildState({ alive: entry.alive }));
      expect(after.lastCombat.attackValue, `живых духов: ${entry.alive}`).toBe(entry.attack);
      expect(after.lastCombat.defenseValue).toBe(2);
      expect(after.lastCombat.combatDamage, `живых духов: ${entry.alive}`).toBe(entry.damage);
      expect(fighterOf(after, '0', 'ifrit').currentHp).toBe(15 - entry.damage);
    }
  });

  it('значение не уходит ниже нуля: атака 1 при трёх мёртвых духах становится 0', () => {
    const after = fight(buildState({ alive: 0, attackValue: 1 }));

    expect(after.lastCombat.attackValue).toBe(0);
    expect(after.lastCombat.combatDamage).toBe(0);
    expect(fighterOf(after, '0', 'ifrit').currentHp).toBe(15);
  });
});
