import { describe, expect, it } from 'vitest';
import { SET_SKILL } from '#shared/actions/skill.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * SET_SKILL — состояние продолжительного умения героя: «действует / перестало действовать».
 * У точечного умения признак «можно разыграть» — открытое окно выбора, у продолжительного окна нет,
 * поэтому флаг живёт в состоянии. Ставит и снимает его само правило умения: контент знает условие,
 * движок его не переписывает.
 */
describe('SET_SKILL', () => {
  it('ставит и снимает флаг действия умения', () => {
    const state = createState();

    SET_SKILL(state, { playerId: '0', active: true });
    expect(player(state, '0').skillActive).toBe(true);

    SET_SKILL(state, { playerId: '0', active: false });
    expect(player(state, '0').skillActive).toBe(false);
  });

  it('без `active` флаг снимается: значение читается только как `true`', () => {
    const state = createState();
    SET_SKILL(state, { playerId: '0', active: true });

    SET_SKILL(state, { playerId: '0' });

    expect(player(state, '0').skillActive).toBe(false);
  });

  it('флаг одного игрока не задевает другого', () => {
    const state = createState();

    SET_SKILL(state, { playerId: '0', active: true });

    expect(player(state, '0').skillActive).toBe(true);
    expect(player(state, '1').skillActive).toBeUndefined();
  });

  it('отклоняет неизвестного игрока', () => {
    const state = createState();
    expect(() => SET_SKILL(state, { playerId: 'nope', active: true })).toThrow(/не найден/);
  });
});
