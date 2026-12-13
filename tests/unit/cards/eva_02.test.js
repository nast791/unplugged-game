/**
 * Карта eva_02 «Смертельный кусь» — атака 3/2.
 * ВО ВРЕМЯ БИТВЫ: если цель под Ослеплением, значение карты +2.
 * Проверяем: без статуса бьёт на 3, со статусом на 5; ослеплённый боец вне этой битвы прибавки не даёт.
 */
import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction } from '#shared/publicApi.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import { createState, fighter, PHASES, player } from '../../fixtures/state.js';

const card = evaCards.find(entry => entry.id === 'eva_02');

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

/** Ева держит «Смертельный кусь»; `blinded` — цель под Ослеплением, `extraFoe` — второй враг. */
const buildState = ({
  blinded = false,
  extraFoe = false,
  betaHp = 13,
  actionsLeft = 2,
} = {}) => {
  const state = createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', 9, 9, { name: 'Ева' })],
        [{ ...card, instanceId: 'eva_02_1' }],
      ),
      slot('1', 'Бета', 2, [unit('beta', 8, betaHp)]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft },
    _enteredHooks: { gameStart: true, turn: true },
  });

  if (blinded) {
    player(state, '1').fighters[0].statuses = {
      blinded: { until: 'sourceTurnEnd', by: '0', atTurn: 1 },
    };
  }
  // второй враг стоит далеко и не попадает под удар: он нужен, чтобы «под Ослеплением» было
  // про цель боя, а не про любого ослеплённого на столе
  if (extraFoe) {
    player(state, '1').fighters.push(unit('gamma', 12, 4, { type: 'assistant' }));
    player(state, '1').fighters[1].statuses = {
      blinded: { until: 'sourceTurnEnd', by: '0', atTurn: 1 },
    };
  }

  return state;
};

const battle = state => {
  const opened = runAction(state, {
    type: 'PICK',
    kind: 'card',
    id: 'eva_02_1',
    playerId: '0',
  });

  return runAction(opened, { type: 'UI_OK', playerId: '1' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта eva_02 «Смертельный кусь»', () => {
  it('описана правилами, момент — из списка', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual(['duringCombat']);
    expect(isMoment(card.rules[0].moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'attack',
      value: 3,
      bonus: 2,
      quantity: 2,
      fighter: 'eva',
    });
    // цель берётся из этой битвы, а статус спрашивается у неё же
    expect(card.rules[0].when[0]).toMatchObject({
      fact: 'COMBAT',
      params: { select: 'opponent' },
      var: 'foe',
    });
    expect(card.rules[0].when[1]).toMatchObject({
      fact: 'FIGHTERS',
      params: { fighterIds: '$foe', status: 'blinded' },
      min: 1,
    });
    expect(card.rules[0].then[0]).toMatchObject({
      action: 'SET_COMBAT',
      op: 'value',
      side: 'self',
      delta: 2,
    });
  });

  it('обычная цель: карта стоит 3 и бьёт на 3', () => {
    const after = battle(buildState());

    expect(after.lastCombat.attackValue).toBe(3);
    expect(after.lastCombat.combatDamage).toBe(3);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(10);
  });

  it('цель под Ослеплением: значение 3 + 2 = 5', () => {
    const after = battle(buildState({ blinded: true }));

    expect(after.lastCombat.attackValue).toBe(5);
    expect(after.lastCombat.combatDamage).toBe(5);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(8);
  });

  it('ослеплён не тот боец: чужой статус на столе прибавки не даёт', () => {
    // ослеплена Гамма, но бьют Бету — цель боя не под статусом
    const after = battle(buildState({ extraFoe: true }));

    expect(fighterOf(after, '1', 'beta').statuses).toBeUndefined();
    expect(after.lastCombat.attackValue).toBe(3);
    expect(fighterOf(after, '1', 'beta').currentHp).toBe(10);
    expect(fighterOf(after, '1', 'gamma').currentHp).toBe(4);
  });
});
