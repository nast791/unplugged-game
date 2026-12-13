import { describe, expect, it } from 'vitest';
import { SWAP_FIGHTERS } from '#shared/actions/swap.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * SWAP_FIGHTERS — обмен местами двух бойцов. Так работает умение Дороти и её карта «Тото отвлекает»:
 * меняются своими клетками, оба остаются на поле. Обмен — не шаг: бойцы не помечаются двигавшимися,
 * а `ignoreForbids` снимает запрет на телепортацию (умение: «никакие запреты не действуют»).
 */
describe('SWAP_FIGHTERS', () => {
  const cellOf = (state, playerId, fighterId) =>
    player(state, playerId).fighters.find(entry => entry.id === fighterId).currentPosition;

  const pair = () => {
    const state = createState();
    player(state, '0').fighters.push({
      id: 'toto',
      name: 'Тото',
      type: 'assistant',
      group: 'toto',
      move: 3,
      attackRange: 1,
      currentHp: 6,
      startHp: 6,
      currentPosition: 10,
    });
    player(state, '1').fighters[0].currentPosition = 9;
    return state;
  };

  it('меняет бойцов клетками, порядок аргументов не важен', () => {
    const state = pair();

    SWAP_FIGHTERS(state, { a: 'alpha', b: 'toto' });

    expect(cellOf(state, '0', 'alpha')).toBe(10);
    expect(cellOf(state, '0', 'toto')).toBe(8);
  });

  it('обмен — не шаг: «двигался в этом ходу» не ставится', () => {
    const state = pair();

    SWAP_FIGHTERS(state, { a: 'alpha', b: 'toto' });

    expect(player(state, '0').fighters.find(f => f.id === 'alpha').movedThisTurn).toBeUndefined();
  });

  it('принимает объекты и списки фактов: в бою сторона приходит как `[{ fighterId }]`', () => {
    const state = pair();

    SWAP_FIGHTERS(state, { a: [{ fighterId: 'alpha' }], b: ['toto'] });

    expect(cellOf(state, '0', 'alpha')).toBe(10);
    expect(cellOf(state, '0', 'toto')).toBe(8);
  });

  it('заморозка держит обмен, ignoreForbids его проводит', () => {
    const state = pair();
    player(state, '0').fighters[0].statuses = { frozen: { until: 'turnEnd' } };

    expect(() => SWAP_FIGHTERS(state, { a: 'alpha', b: 'toto' })).toThrow(/заморожен/);

    SWAP_FIGHTERS(state, { a: 'alpha', b: 'toto', ignoreForbids: true });

    expect(cellOf(state, '0', 'alpha')).toBe(10);
    // сам статус остаётся: умение обходит запрет только на время обмена
    expect(player(state, '0').fighters[0].statuses.frozen).toBeTruthy();
  });

  it('отклоняет одного бойца дважды, отсутствующего и ушедшего с поля', () => {
    const state = pair();
    expect(() => SWAP_FIGHTERS(state, { a: 'alpha', b: 'alpha' })).toThrow(/два разных/);
    expect(() => SWAP_FIGHTERS(state, { a: 'alpha' })).toThrow(/нужны a и b/);
    expect(() => SWAP_FIGHTERS(state, { a: 'alpha', b: 'nope' })).toThrow(/не найден/);

    player(state, '0').fighters[0].currentPosition = null;
    expect(() => SWAP_FIGHTERS(state, { a: 'alpha', b: 'toto' })).toThrow(/на поле/);
  });
});
