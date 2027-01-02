/**
 * «Ледяное зеркало» (snow-queen_09): гибрид 2 с меткой `shard`; если боец оппонента в этой битве
 * стоит на льду, значения карт меняются местами, а боец получает заморозку до конца своего следующего хода.
 * Тест проверяет условие, обмен и заморозку до расчёта, отсутствие эффекта без льда и то, что
 * сыгранная карта становится осколком в сбросе.
 */
import { describe, expect, it } from 'vitest';
import { shardCount } from '#shared/helpers/shards.js';
import { runAction } from '#shared/publicApi.js';
import ifritCards from '../../../server/content/heroes/ifrit/cards.js';
import snowQueenCards from '../../../server/content/heroes/snow-queen/cards.js';
import { card, createState, discard, fighter, hand, PHASES, player } from '../../fixtures/state.js';

const card09 = snowQueenCards.find(entry => entry.id === 'snow-queen_09');
const attack = ifritCards.find(entry => entry.id === 'ifrit_01');

/** Линия 1—2—3—4: королева на 2, Ифрит на 3 — он объявляет бой. */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3], terrain: 'ice' },
  ],
};

/** Тот же бой, но Ифрит стоит на песке: условие зеркала не выполняется. */
const dryMap = {
  ...lineMap,
  id: 'line-dry',
  nodes: lineMap.nodes.map(node => (node.id === 3 ? { ...node, terrain: 'desert' } : { ...node })),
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

const slot = (id, name, order, fighters, { hand = [], deck = [], discard = [] } = {}) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone(deck),
  hand: zone(hand),
  discard: zone(discard),
  fighters,
});

const foeCard = (id, title, bonus) => ({
  id,
  instanceId: id,
  title,
  type: 'defense',
  value: 2,
  bonus,
  fighter: 'any',
});

/**
 * Ифрит бьёт «Чистым пламенем» (6), королева защищается «Ледяным зеркалом» (2). В руке Ифрита,
 * кроме карты атаки, лежат две карты — после боя они должны остаться в руке.
 */
const buildState = ({ foeHand, map = lineMap } = {}) =>
  createState({
    phase: PHASES.turn,
    map,
    players: [
      slot(
        '0',
        'Снежная королева',
        1,
        [unit('snow-queen', 2, 16, { attackRange: 3 })],
        {
          hand: [{ ...card09, instanceId: 'sq09_1' }, card({ id: 'sq_spare', bonus: 1 })],
          deck: [card({ id: 'sq_deck', bonus: 1 })],
        },
      ),
      slot('1', 'Ифрит', 2, [unit('ifrit', 3, 14)], {
        hand:
          foeHand ??
          [
            { ...attack, instanceId: 'ifrit_01_1' },
            foeCard('foe_a', 'Ледяной панцирь', 1),
            foeCard('foe_b', 'Укус', 2),
          ],
        deck: [card({ id: 'foe_deck', bonus: 1 })],
      }),
    ],
    turn: { index: 1, playerId: '1', actedRound: ['1'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Ифрит атакует, королева защищается «Ледяным зеркалом». */
const battle = (state = buildState()) => {
  const opened = runAction(state, { type: 'PICK', kind: 'card', id: 'ifrit_01_1', playerId: '1' });
  return runAction(opened, { type: 'PICK', kind: 'card', id: 'sq09_1', playerId: '0' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта snow-queen_09 «Ледяное зеркало»', () => {
  it('описана правилами: обмен значений и заморозка при враге на льду', () => {
    expect(card09).toMatchObject({
      type: 'hybrid',
      value: 2,
      bonus: 2,
      quantity: 3,
      tags: ['shard'],
      terrains: ['ice'],
      statuses: ['frozen'],
    });
    expect(card09.rules[0].moment).toBe('duringCombat');
    expect(card09.rules[0].when).toEqual([
      { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
      { fact: 'FIGHTERS', params: { fighterIds: '$foe', terrain: 'ice' }, min: 1 },
      { fact: 'COMBAT', params: { bonus: 'opponent' } },
    ]);
    expect(card09.rules[0].then).toEqual([
      { action: 'SET_COMBAT', op: 'swapValues' },
      {
        action: 'SET_STATUS',
        fighterIds: '$foe',
        status: 'frozen',
        value: true,
        until: 'ownerNextTurnEnd',
      },
    ]);
  });

  it('враг на льду: значения карт меняются местами до расчёта', () => {
    const after = battle();

    expect(after.lastCombat).toMatchObject({
      attackValue: 2,
      defenseValue: 6,
      combatDamage: 0,
      winner: 'defender',
    });
    expect(fighterOf(after, '0', 'snow-queen').currentHp).toBe(16);
    expect(fighterOf(after, '1', 'ifrit').currentHp).toBe(14);
    expect(fighterOf(after, '1', 'ifrit').statuses?.frozen).toMatchObject({
      until: 'ownerNextTurnEnd',
    });
    // рука противника больше не страдает, а карта королевы уходит в сброс и считается осколком
    expect(hand(player(after, '1')).map(entry => entry.id)).toEqual(['foe_a', 'foe_b']);
    expect(discard(player(after, '1')).map(entry => entry.id)).toEqual(['ifrit_01']);
    expect(discard(player(after, '0')).map(entry => entry.id)).toEqual(['snow-queen_09']);
    expect(shardCount(after, '0')).toBe(1);
  });

  it('враг не на льду: значения не меняются', () => {
    const after = battle(buildState({ map: dryMap }));

    expect(after.lastCombat).toMatchObject({
      attackValue: 6,
      defenseValue: 2,
      combatDamage: 4,
      winner: 'attacker',
    });
    expect(fighterOf(after, '0', 'snow-queen').currentHp).toBe(12);
    expect(fighterOf(after, '1', 'ifrit').statuses?.frozen).toBeUndefined();
    expect(hand(player(after, '1')).map(entry => entry.id)).toEqual(['foe_a', 'foe_b']);
  });
});
