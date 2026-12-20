import { describe, expect, it } from 'vitest';
import {
  MUTATION,
  accepted,
  acceptedDelta,
  chooseKeys,
  makeRng,
  mutateGenome,
  normalQuantile,
  pairedDelta,
  thresholdFor,
} from '../../../bot/learn/evolution.js';

/**
 * Эволюционный цикл: правила мутации из `.docs/bot-genes/genes-design.md` §1 и статистика отбора.
 * Мутации считаются на маленьком наборе с теми же ключами, что у героя; ГПСЧ детерминирован.
 */
const base = {
  attack: 10,
  step: 8,
  finish: 12,
  movePassIdle: 10,
  hold: 4,
  swap: 2,
  anchor: 1,
  guard: 3,
  guardFloor: 1,
  empty: 0,
};

const seed = { ...base, hold: 5, empty: 2 };

describe('мутация генома', () => {
  it('выбор ключей детерминирован и уважает замороженные', () => {
    const first = chooseKeys(base, { count: 3, rng: makeRng(7) });
    const second = chooseKeys(base, { count: 3, rng: makeRng(7) });
    expect(first).toEqual(second);
    expect(first).toHaveLength(3);
    expect(first).not.toContain('attack');
    expect(chooseKeys(base, { keys: 'step,unknown', rng: makeRng(7) })).toEqual(['step']);
  });

  it('положительный ген выключается или масштабируется; attack заморожен', () => {
    const zero = mutateGenome(base, seed, makeRng(1), {
      keys: 'step',
      zeroRate: 1,
      linkRate: 0,
    });
    expect(zero.genes.step).toBe(0);
    expect(zero.changed).toBe(true);

    const scaled = mutateGenome(base, seed, makeRng(1), {
      keys: 'step',
      zeroRate: 0,
      scale: [2, 2],
      linkRate: 0,
    });
    expect(scaled.genes.step).toBe(16);

    const frozen = mutateGenome(base, seed, makeRng(1), { keys: 'attack', zeroRate: 1 });
    expect(frozen.genes.attack).toBe(10);
    expect(frozen.changed).toBe(false);
  });

  it('ноль включается в значение сида, а не в дефолт; нулевой ген без включения не меняется', () => {
    const on = mutateGenome(base, seed, makeRng(3), {
      keys: 'empty',
      turnOn: 1,
      linkRate: 0,
    });
    expect(on.genes.empty).toBe(2);

    const still = mutateGenome(base, seed, makeRng(3), {
      keys: 'empty',
      turnOn: 0,
      linkRate: 0,
    });
    expect(still.genes.empty).toBe(0);
    expect(still.changed).toBe(false);
  });

  it('пол обязателен для finish/movePassIdle и связка swap+anchor мутирует вместе', () => {
    const floor = mutateGenome(base, seed, makeRng(1), {
      keys: 'finish,movePassIdle',
      zeroRate: 1,
      linkRate: 0,
    });
    expect(floor.genes.finish).toBe(1);
    expect(floor.genes.movePassIdle).toBe(1);

    const linked = mutateGenome(base, seed, makeRng(1), {
      keys: 'swap',
      zeroRate: 1,
      linkRate: 1,
    });
    expect(linked.genes.swap).toBe(0);
    expect(linked.genes.anchor).toBe(0);
    expect(linked.mutations.map(entry => entry.key).sort()).toEqual(['anchor', 'swap']);
  });

  it('потолок мутации не уносит вес', () => {
    const huge = mutateGenome(base, seed, makeRng(1), {
      keys: 'step',
      zeroRate: 0,
      scale: [100, 100],
      linkRate: 0,
    });
    expect(huge.genes.step).toBe(MUTATION.maxValue);
  });
});

describe('статистика эволюции', () => {
  it('парная дельта считает только завершённые пары', () => {
    const stats = pairedDelta([1, 0, 1, 0, null], [1, 1, 1, 0, 1]);
    expect(stats.n).toBe(4);
    expect(stats.mean).toBeCloseTo(0.25);
    expect(stats.up).toBe(1);
    expect(stats.down).toBe(0);
    expect(stats.same).toBe(3);
    expect(stats.t).toBeGreaterThan(0);
  });

  it('квантиль и порог Бонферрони', () => {
    expect(normalQuantile(0.5)).toBe(0);
    expect(normalQuantile(0.975)).toBeCloseTo(1.959964, 5);
    expect(normalQuantile(0.995)).toBeCloseTo(2.575829, 5);
    expect(thresholdFor(1)).toBeCloseTo(1.959964, 5);
    expect(thresholdFor(8)).toBeGreaterThan(thresholdFor(4));
  });

  it('принимается только положительная дельта выше порога', () => {
    expect(accepted({ mean: 0.2, t: 3 }, 2.5)).toBe(true);
    expect(accepted({ mean: 0.2, t: 2.4 }, 2.5)).toBe(false);
    expect(accepted({ mean: -0.2, t: 3 }, 2.5)).toBe(false);
  });

  it('порог по дельте принимает +5 п.п. без требования t', () => {
    expect(acceptedDelta({ mean: 0.05, t: 0.5 }, 0.05)).toBe(true);
    expect(acceptedDelta({ mean: 0.049, t: 5 }, 0.05)).toBe(false);
    expect(acceptedDelta({ mean: -0.01, t: 0 }, 0)).toBe(false);
  });
});
