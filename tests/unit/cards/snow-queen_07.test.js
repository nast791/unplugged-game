/**
 * «Поцелуй зимы» (snow-queen_07): гибрид 5; на победе добор карты и +1 здоровье своему бойцу
 * из битвы. Тест проверяет победу (добор, лечение, верх колоды), поражение (ничего) и потолок
 * лечения по начальному здоровью.
 */
import { describe, expect, it } from 'vitest';
import { runAction } from '#shared/publicApi.js';
import snowQueenCards from '../../../server/content/heroes/snow-queen/cards.js';
import { card, createState, discard, fighter, hand, PHASES, player } from '../../fixtures/state.js';

const card07 = snowQueenCards.find(entry => entry.id === 'snow-queen_07');

/** Линия 1—2—3—4—5: королева на 1, противник на 2, своя ворона на 4 (вне досягаемости). */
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
  startHp: extra.startHp ?? hp,
  ...extra,
});

const crow = cell =>
  unit('crow_1', cell, 1, {
    name: 'Кристальная ворона',
    type: 'assistant',
    group: 'crow',
    move: 3,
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

const guard = {
  id: 'guard',
  instanceId: 'guard_1',
  title: 'Крепкий щит',
  type: 'defense',
  value: 8,
  bonus: 1,
  fighter: 'any',
};

/** Королева со 12 из 16 здоровья бьёт «Поцелуем зимы» (5); своя ворона стоит в стороне. */
const buildState = ({ hp = 12, startHp = 16, foeGuard = false } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Снежная королева',
        1,
        [unit('snow-queen', 1, hp, { startHp, attackRange: 3 }), crow(4)],
        {
          hand: [{ ...card07, instanceId: 'sq07_1' }],
          deck: [card({ id: 'deck_a', bonus: 1 }), card({ id: 'deck_b', bonus: 1 })],
        },
      ),
      slot('1', 'Ифрит', 2, [unit('ifrit', 2, 20)], {
        hand: foeGuard ? [guard] : [],
        deck: [card({ id: 'foe_deck', bonus: 1 })],
      }),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Королева атакует; защитник либо пасует, либо выкладывает `guard`. */
const battle = (state = buildState()) => {
  const opened = runAction(state, { type: 'PICK', kind: 'card', id: 'sq07_1', playerId: '0' });
  const guardInHand = hand(player(state, '1')).some(entry => entry.id === 'guard');
  return guardInHand
    ? runAction(opened, { type: 'PICK', kind: 'card', id: 'guard_1', playerId: '1' })
    : runAction(opened, { type: 'UI_OK', playerId: '1' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта snow-queen_07 «Поцелуй зимы»', () => {
  it('победа: добор карты и +1 здоровье своему бойцу из битвы', () => {
    const after = battle();

    expect(after.lastCombat).toMatchObject({ attackValue: 5, combatDamage: 5, winner: 'attacker' });
    expect(fighterOf(after, '0', 'snow-queen').currentHp).toBe(13);
    // добор идёт с верха колоды (конец массива)
    expect(hand(player(after, '0')).map(entry => entry.id)).toEqual(['deck_b']);
    // ворона в бою не участвовала и не лечится
    expect(fighterOf(after, '0', 'crow_1').currentHp).toBe(1);
    expect(discard(player(after, '0')).map(entry => entry.id)).toEqual(['snow-queen_07']);
  });

  it('поражение: ни карты, ни лечения', () => {
    const after = battle(buildState({ foeGuard: true }));

    expect(after.lastCombat).toMatchObject({
      attackValue: 5,
      defenseValue: 8,
      combatDamage: 0,
      winner: 'defender',
    });
    expect(fighterOf(after, '0', 'snow-queen').currentHp).toBe(12);
    expect(hand(player(after, '0'))).toHaveLength(0);
  });

  it('выше начального здоровья лечение не поднимает, но карта всё равно добирается', () => {
    const after = battle(buildState({ hp: 15, startHp: 15 }));

    expect(fighterOf(after, '0', 'snow-queen').currentHp).toBe(15);
    expect(hand(player(after, '0')).map(entry => entry.id)).toEqual(['deck_b']);
  });
});
