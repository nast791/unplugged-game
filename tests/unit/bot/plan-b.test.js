import { describe, expect, it } from 'vitest';
import { planBOf } from '../../../bot/play/decide.js';
import { weightsFor } from '../../../bot/play/policy.js';
import { createState } from '../../fixtures/state.js';

const zone = cards => ({ visibility: [], cards });

const fighter = (id, type, cell, hp, extra = {}) => ({
  id,
  name: id,
  type,
  move: 2,
  attackRange: 1,
  currentHp: hp,
  hp,
  currentPosition: cell,
  ...extra,
});

const map = {
  id: 'plan-b',
  nodes: [1, 2, 3].map(id => ({ id, neighbors: [id - 1, id + 1].filter(n => n >= 1 && n <= 3), terrain: 'field' })),
};

const stateOf = ({ totoHp = 6 } = {}) =>
  createState({
    map,
    players: [
      {
        id: '0',
        order: 1,
        heroId: 'dorothy',
        placementReady: true,
        // «Грызёт за пятки» привязана к Тото: пока карта в колоде, герой — Дороти
        deck: zone([{ id: 'dorothy_06' }]),
        hand: zone([]),
        discard: zone([]),
        fighters: [fighter('dorothy', 'hero', 1, 13), fighter('toto', 'assistant', 2, totoHp, { group: 'toto' })],
      },
      {
        id: '1',
        order: 2,
        heroId: 'ifrit',
        placementReady: true,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [fighter('ifrit', 'hero', 3, 15)],
      },
    ],
  });

describe('план Б без Тото (M8)', () => {
  it('живой Тото — режим выключен', () => {
    expect(planBOf(stateOf(), '0')).toBe(null);
  });

  it('Тото погиб — включаются защита, добор и осторожность', () => {
    expect(planBOf(stateOf({ totoHp: 0 }), '0')).toEqual({
      defense: 0.5,
      draw: 0.3,
      aggression: 0.5,
    });
  });

  it('множители плана Б меняют веса: защита выше, атака ниже, добор выше', () => {
    const base = { heroId: 'dorothy', hand: 3, canDraw: true };
    const calm = weightsFor('trade', base);
    const plan = weightsFor('trade', { ...base, planB: { defense: 0.5, draw: 0.3, aggression: 0.5 } });

    expect(plan.defend).toBeGreaterThan(calm.defend);
    expect(plan.attack).toBeLessThan(calm.attack);
    expect(plan.draw).toBeGreaterThan(calm.draw);
  });

  it('у героя без Тото режима нет', () => {
    const state = stateOf({ totoHp: 0 });
    expect(planBOf(state, '1')).toBe(null);
  });
});
