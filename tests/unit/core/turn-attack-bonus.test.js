import { describe, expect, it } from 'vitest';
import { SET_TURN_BONUS } from '#shared/actions/base.js';
import { runAction } from '#shared/publicApi.js';
import { createState, fighter, PHASES } from '../../fixtures/state.js';

const zone = cards => ({ visibility: [], cards });

const attackCard = () => ({
  id: 'bonus_atk',
  instanceId: 'bonus_atk_1',
  title: 'Атака с прибавкой',
  type: 'attack',
  value: 4,
  bonus: 1,
  fighter: 'any',
  rules: [
    {
      moment: 'duringCombat',
      then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 2 }],
    },
  ],
});

const cancelCard = () => ({
  id: 'cancel_def',
  instanceId: 'cancel_def_1',
  title: 'Отмена свойств',
  type: 'defense',
  value: 3,
  bonus: 1,
  fighter: 'any',
  rules: [
    {
      moment: 'immediately',
      then: [{ action: 'SET_COMBAT', op: 'cancelEffects', side: 'opponent' }],
    },
  ],
});

/**
 * Игрок 0 атакует картой с +2 своего `duringCombat`, а поверх неё получает +2 бонуса хода.
 * Если отмена свойств работает только на свойство карты, итог — 4 + 2 (бонус) = 6, а не 8 и не 4.
 */
const state = () =>
  createState({
    phase: PHASES.turn,
    players: [
      {
        id: '0',
        name: 'Ева',
        order: 1,
        placementReady: true,
        heroId: 'eva',
        deck: zone([]),
        hand: zone([attackCard()]),
        discard: zone([]),
        fighters: [
          fighter({
            id: 'eva',
            name: 'Ева',
            type: 'hero',
            currentPosition: 8,
            currentHp: 15,
            attackRange: 3,
          }),
        ],
      },
      {
        id: '1',
        name: 'Бета',
        order: 2,
        placementReady: true,
        deck: zone([]),
        hand: zone([cancelCard()]),
        discard: zone([]),
        fighters: [
          fighter({
            id: 'beta',
            name: 'Бета',
            type: 'hero',
            currentPosition: 9,
            currentHp: 13,
          }),
        ],
      },
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2, actionsTotal: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

describe('бонус следующей атаки', () => {
  it('применяется после свойств карты, поэтому отмена свойств его не снимает', () => {
    const before = state();
    SET_TURN_BONUS(before, { key: 'attack', delta: 2 });

    const opened = runAction(before, {
      type: 'PICK',
      kind: 'card',
      id: 'bonus_atk_1',
      playerId: '0',
    });
    const after = runAction(opened, {
      type: 'PICK',
      kind: 'card',
      id: 'cancel_def_1',
      playerId: '1',
    });

    // 4 — печатное число, +2 свойства отменено, +2 бонуса хода осталось
    expect(after.lastCombat.attackValue).toBe(6);
    expect(after.lastCombat.defenseValue).toBe(3);
    expect(after.lastCombat.combatDamage).toBe(3);
    // сколько дал бонус хода, записано в бою: по этой записи сводка битвы объясняет +2
    expect(after.lastCombat.turnAttackBonus).toBe(2);
    expect(after.turn.bonus.attack).toBe(0);
  });
});
