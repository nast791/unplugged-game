import { describe, expect, it } from 'vitest';
import { actionsFor } from '../../../bot/play/decide.js';
import { boostWeight } from '../../../bot/play/policy.js';
import { createState } from '../../fixtures/state.js';

/**
 * Усиление движения картой. Движок это умеет давно (`shared/phases/movement.js`: радиус = `move` +
 * бонус, одно усиление за действие), но бот не предлагал вариант вовсе — карты усиления просто не
 * попадали в перечень. Проверяем и цену (`boostWeight`), и то, что вариант появляется в перечне.
 */

const zone = cards => ({ visibility: [], cards });

const unit = (id, type, cell, hp, extra = {}) => ({
  id,
  name: id,
  type,
  move: 2,
  attackRange: 1,
  currentHp: hp,
  currentPosition: cell,
  ...extra,
});

const slot = (id, heroId, units, handCards = []) => ({
  id,
  name: id,
  order: id === '0' ? 1 : 2,
  heroId,
  placementReady: true,
  deck: zone([]),
  hand: zone(handCards),
  discard: zone([]),
  fighters: units,
});

const lineMap = {
  id: 'line',
  name: 'Line',
  nodes: [
    { id: 1, neighbors: [2], x: 0, y: 0 },
    { id: 2, neighbors: [1, 3], x: 1, y: 0 },
    { id: 3, neighbors: [2, 4], x: 2, y: 0 },
    { id: 4, neighbors: [3], x: 3, y: 0 },
  ],
};

const stateWith = (cards, fighters = [unit('dorothy', 'hero', 1, 13)]) => {
  const state = createState({
    map: lineMap,
    players: [
      slot('0', 'dorothy', fighters, cards),
      slot('1', 'ifrit', [unit('ifrit', 'hero', 4, 14)]),
    ],
  });
  state.movement = { playerId: '0', budget: 2 };
  return state;
};

const boostOption = (state, id = 'wildcard_1') =>
  actionsFor(state, '0', { policy: 'trade' }).find(
    option => option.action.kind === 'card' && String(option.action.id) === String(id),
  );

describe('цена усиления движения', () => {
  it('мёртвая карта (боец ушёл) — усиление всегда выгодно', () => {
    expect(boostWeight({ bonus: 2, combat: 0 })).toBe(2);
  });

  it('сильная карта за одну клетку не усиливается', () => {
    expect(boostWeight({ bonus: 1, combat: 4 })).toBe(0);
  });

  it('карта 2/2 — на грани, по умолчанию не усиливаем', () => {
    expect(boostWeight({ bonus: 2, combat: 2 })).toBe(0);
  });

  it('против дальника та же карта 2/2 уже усиливается', () => {
    expect(boostWeight({ bonus: 2, combat: 2, ranged: true })).toBeGreaterThan(0);
  });

  it('нулевой бонус — усиления нет', () => {
    expect(boostWeight({ bonus: 0, combat: 0 })).toBe(0);
  });
});

describe('усиление в перечне хода', () => {
  it('карта без бойца (усиление только) попадает в перечень', () => {
    const card = {
      id: 'dorothy_06',
      instanceId: 'dorothy_06_1',
      type: 'hybrid',
      value: 3,
      bonus: 1,
      fighter: 'toto',
    };
    expect(boostOption(stateWith([card]), 'dorothy_06_1')?.weight).toBe(1);
  });

  it('сильная карта под живого героя в перечень не попадает', () => {
    const card = {
      id: 'dorothy_08',
      instanceId: 'dorothy_08_1',
      type: 'attack',
      value: 4,
      bonus: 1,
      fighter: 'dorothy',
    };
    expect(boostOption(stateWith([card]), 'dorothy_08_1')).toBeUndefined();
  });

  it('живая карта при ходе с прогрессом не усиливается: усиление — последнее средство', () => {
    const card = { id: 'wildcard', instanceId: 'wildcard_1', type: 'effect', value: 1, bonus: 2 };
    expect(boostOption(stateWith([card]))).toBeUndefined();
  });
});
