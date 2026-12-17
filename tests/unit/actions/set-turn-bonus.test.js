import { describe, expect, it } from 'vitest';
import { SET_TURN_BONUS } from '#shared/actions/base.js';
import { createState } from '../../fixtures/state.js';

/**
 * SET_TURN_BONUS — прибавка к бонусу текущего хода. Ева ставит `attack: 2`, и следующий удар в том же
 * ходу получает её; остальные поля нужны для общего вида и обнуляются началом следующего хода.
 */
describe('SET_TURN_BONUS', () => {
  it('меняет выбранный бонус и не трогает остальные', () => {
    const state = createState();
    SET_TURN_BONUS(state, { key: 'attack', delta: 2 });

    expect(state.turn.bonus).toEqual({ movement: 0, attack: 2, defense: 0, actions: 0 });
  });

  it('складывает и переписывает значение через `to`', () => {
    const state = createState();
    SET_TURN_BONUS(state, { key: 'attack', delta: 1 });
    SET_TURN_BONUS(state, { key: 'attack', delta: 1 });
    expect(state.turn.bonus.attack).toBe(2);

    SET_TURN_BONUS(state, { key: 'attack', to: 0 });
    expect(state.turn.bonus.attack).toBe(0);
  });

  it('не даёт уйти в минус и отклоняет неизвестное поле', () => {
    const state = createState();
    expect(() => SET_TURN_BONUS(state, { key: 'attack', delta: -1 })).toThrow(/меньше 0/);
    expect(() => SET_TURN_BONUS(state, { key: 'unknown', delta: 1 })).toThrow(/неизвестный/);
    expect(() => SET_TURN_BONUS(state, { key: 'attack', delta: 0 })).toThrow(/ненулевой/);
  });

  it('`to` не принимает отрицательное и нецелое, delta вместе с to — ошибка', () => {
    const state = createState();
    expect(() => SET_TURN_BONUS(state, { key: 'attack', to: -1 })).toThrow(/не меньше 0/);
    expect(() => SET_TURN_BONUS(state, { key: 'attack', to: 1.5 })).toThrow(/целое/);
    expect(() => SET_TURN_BONUS(state, { key: 'attack', to: 1, delta: 1 })).toThrow(/одно/);
  });
});
