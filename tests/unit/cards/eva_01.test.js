/**
 * Карта eva_01 «Я вижу дно!» — атака 4/4.
 * ВО ВРЕМЯ БИТВЫ: если у Евы 6 или меньше здоровья, значение карты становится 7.
 * Проверяем: обычная атака стоит 4, при HP ≤ 6 — ровно 7, а на 7 HP порог ещё не срабатывает.
 */
import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import { createState, discard, fighter, PHASES, player } from '../../fixtures/state.js';

const card = evaCards.find(entry => entry.id === 'eva_01');

/** Линия 8—9—10—11—12: 8 и 9 — пустыня (область Евы), дальше вода, лес и снова пустыня. */
const lineMap = {
  id: 'eva-line',
  name: 'Eva line',
  nodes: [
    { id: 8, terrain: 'desert' },
    { id: 9, terrain: 'desert' },
    { id: 10, terrain: 'water' },
    { id: 11, terrain: 'forest' },
    { id: 12, terrain: 'desert' },
  ].map((node, index, list) => ({
    ...node,
    x: index,
    y: 0,
    neighbors: [list[index - 1]?.id, list[index + 1]?.id].filter(id => id != null),
  })),
};

const zone = cards => ({ visibility: [], cards });

const eva = (cell = 9, hp = 9) => ({
  ...fighter({
    id: 'eva',
    name: 'Ева',
    type: 'hero',
    currentPosition: cell,
    currentHp: hp,
    move: 3,
    attackRange: 1,
  }),
  startHp: 9,
});

const beta = (cell = 8, hp = 13) => ({
  ...fighter({
    id: 'beta',
    name: 'Бета',
    type: 'hero',
    currentPosition: cell,
    currentHp: hp,
    move: 2,
    attackRange: 1,
  }),
  startHp: 13,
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

/** Ева держит «Я вижу дно!» и атакует Бету вплотную (8). */
const buildState = ({ evaHp = 9, actionsLeft = 2 } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot('0', 'Ева', 1, [eva(9, evaHp)], [{ ...card, instanceId: 'eva_01_1' }]),
      slot('1', 'Бета', 2, [beta()]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Ева играет карту, Бета защиты не имеет и пасует — бой доигрывается до конца. */
const battle = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'eva_01_1',
    playerId: '0',
  });

  return runAction(opened, { type: 'UI_OK', playerId: '1' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта eva_01 «Я вижу дно!»', () => {
  it('описана правилами, момент — из списка', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual(['duringCombat']);
    expect(isMoment(card.rules[0].moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'attack',
      value: 4,
      bonus: 4,
      quantity: 2,
      fighter: 'eva',
    });
    // порог читается остатком здоровья Евы, а не числом потраченных жизней
    expect(card.rules[0].when[0]).toMatchObject({
      fact: 'FIGHTERS',
      params: { fighterIds: ['eva'], hpMax: 6 },
      min: 1,
    });
    // «значение карты становится 7» — число целиком, а не прибавка
    expect(card.rules[0].then[0]).toMatchObject({
      action: 'SET_COMBAT',
      op: 'value',
      side: 'self',
      to: 7,
    });
  });

  it('здоровая Ева (9 HP) бьёт четвёркой печатного значения', () => {
    const after = battle(buildState({ evaHp: 9 }));

    expect(after.lastCombat.attackValue).toBe(4);
    expect(after.lastCombat.defenseValue).toBe(0);
    expect(after.lastCombat.combatDamage).toBe(4);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(9);
    expect(discard(player(after, '0')).map(entry => entry.id)).toEqual(['eva_01']);
  });

  it('на 6 HP значение становится 7, и седьмёрка уходит в урон', () => {
    const after = battle(buildState({ evaHp: 6 }));

    expect(after.lastCombat.attackValue).toBe(7);
    expect(after.lastCombat.combatDamage).toBe(7);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(6);
    // у Евы остаётся 6 — порог при этом уже сработал
    expect(fighterOf(after, '0', 'eva').currentHp).toBe(6);
  });

  it('порог строгий: на 7 HP карта ещё стоит 4', () => {
    const after = battle(buildState({ evaHp: 7 }));

    expect(after.lastCombat.attackValue).toBe(4);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(9);
  });
});
