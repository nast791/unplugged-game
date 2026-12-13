import { describe, expect, it } from 'vitest';
import { SET_ACTIONS } from '#shared/actions/base.js';
import { openAction } from '#shared/helpers/turn.js';
import { ap, createState } from '../../fixtures/state.js';

/**
 * SET_ACTIONS — остаток действий хода: карта или способность «+1 действие», «закончите ход оппонента».
 *
 * Объявление действия остаток **не трогает**: оно открывает действие (`openAction`), а списывает единицу
 * его конец. Поэтому итоги прошлого действия снимает объявление нового, а не эта правка остатка.
 */
describe('SET_ACTIONS', () => {
  it('списывает и добавляет действия', () => {
    const spent = createState({ actionsLeft: 2 });
    expect(ap(SET_ACTIONS(spent, { playerId: '0', delta: -1 }))).toBe(1);

    const gained = createState({ actionsLeft: 2 });
    expect(ap(SET_ACTIONS(gained, { playerId: '0', delta: 1 }))).toBe(3);
  });

  /**
   * Итоги прошлого действия снимает **объявление** нового (`openAction` в `shared/helpers/turn.js`),
   * а не экшен остатка: запись боя нужна окну до последнего клика «Закрыть», и `SET_ACTIONS` может
   * позвать карта внутри текущего действия.
   */
  it('итоги прошлого боя снимает объявление действия, а не правка остатка', () => {
    const opened = createState({ actionsLeft: 2 });
    opened.lastCombat = { combatDamage: 2 };
    opened.lastBonus = { amount: 1 };
    openAction(opened, { playerId: '0', kind: 'attack' });
    expect(opened.lastCombat).toBeNull();
    expect(opened.lastBonus).toBeNull();

    const spent = createState({ actionsLeft: 2 });
    spent.lastCombat = { combatDamage: 2 };
    SET_ACTIONS(spent, { playerId: '0', delta: -1 });
    expect(spent.lastCombat).toEqual({ combatDamage: 2 });

    const gained = createState({ actionsLeft: 2 });
    gained.lastCombat = { combatDamage: 2 };
    SET_ACTIONS(gained, { playerId: '0', delta: 1 });
    expect(gained.lastCombat).toEqual({ combatDamage: 2 });
  });

  it('не даёт уйти в минус', () => {
    const state = createState({ actionsLeft: 0 });
    expect(() => SET_ACTIONS(state, { playerId: '0', delta: -1 })).toThrow(/нет действий/);
  });

  /**
   * «Закончите ход оппонента» (`to: 0`, «Пузом кверху» Евы) — свойство внутри текущего действия,
   * а не объявление нового. Если бы оно снимало итоги, у окна битвы не осталось бы записи боя: кнопки
   * «Закрыть» игрок не увидел бы, а свойства «после битвы» не узнали бы своих бойцов (факт `COMBAT`).
   */
  it('`to` остаток действий меняет, но итоги действия не снимает', () => {
    const state = createState({ actionsLeft: 2 });
    state.lastCombat = { combatDamage: 2 };
    state.lastBonus = { amount: 1 };
    state.lastSkill = { playerId: '0', skillId: 's', moment: 'turnStart' };

    SET_ACTIONS(state, { playerId: '0', to: 0 });

    expect(ap(state)).toBe(0);
    expect(state.lastCombat).toEqual({ combatDamage: 2 });
    expect(state.lastBonus).toEqual({ amount: 1 });
    expect(state.lastSkill).toMatchObject({ skillId: 's' });
  });

  it('отклоняет неизвестного игрока и нулевой delta', () => {
    const state = createState();
    expect(() => SET_ACTIONS(state, { playerId: 'missing', delta: -1 })).toThrow(/не найден/);
    expect(() => SET_ACTIONS(state, { playerId: '0', delta: 0 })).toThrow(/delta/);
  });

  it('`to` на уже нулевом остатке — не ошибка и не событие', () => {
    const state = createState({ actionsLeft: 0 });
    expect(SET_ACTIONS(state, { playerId: '0', to: 0 })).toBe(state);
  });

  it('`to` не принимает отрицательное и нецелое, delta вместе с to — ошибка', () => {
    const state = createState({ actionsLeft: 2 });
    expect(() => SET_ACTIONS(state, { playerId: '0', to: -1 })).toThrow(/не меньше 0/);
    expect(() => SET_ACTIONS(state, { playerId: '0', to: 1.5 })).toThrow(/целое/);
    expect(() => SET_ACTIONS(state, { playerId: '0', to: 1, delta: 1 })).toThrow(/одно/);
  });

  it('выданное действие растёт в общем счёте хода, списанное — нет', () => {
    const state = createState({ actionsLeft: 2 });
    state.turn.actionsTotal = 2;

    SET_ACTIONS(state, { playerId: '0', delta: 1 });
    expect(state.turn.actionsLeft).toBe(3);
    expect(state.turn.actionsTotal).toBe(3);

    SET_ACTIONS(state, { playerId: '0', delta: -2 });
    expect(state.turn.actionsLeft).toBe(1);
    expect(state.turn.actionsTotal).toBe(3);
  });
});
