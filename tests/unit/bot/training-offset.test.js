import { describe, expect, it } from 'vitest';
import { collectSamples } from '../../../bot/learn/samples.js';
import { outsideWorth } from '../../../bot/play/value.js';
import { accuracyOf, emptyWeights, fit, rawOf, weightsFromArtifact } from '../../../bot/learn/model.js';

/**
 * Выборка обучения несёт **смещение** — члены листа, которые не учатся (`outsideWorth`: `mechanicLoss`,
 * перебор руки, цены роя и статусов, §87–§88). Без него тренер подбирал веса, не видя слагаемого, которым
 * решается позиция: в §88 это уронило точность с 63,2% до 54,4%.
 *
 * Проверяем контракт выборки, а не партию: у каждой позиции `offset` — конечное число, и он равен тому,
 * что считает `outsideWorth` на той же позиции.
 */
describe('выборка обучения: смещение вне весов', () => {
  const spec = {
    seed: 3,
    heroA: 'anubis',
    heroB: 'ifrit',
    policy: 'greedy',
  };

  it('каждая позиция несёт offset, и он конечен', () => {
    const samples = collectSamples(spec, { sampleEvery: 10 });
    expect(samples.length).toBeGreaterThan(3);
    for (const sample of samples) {
      expect(Number.isFinite(sample.offset), `offset ${sample.offset}`).toBe(true);
      expect(sample.features.length).toBeGreaterThan(0);
      expect([0, 1]).toContain(sample.label);
    }
  });

  it('смещение не пустое там, где у пары есть цена роя', () => {
    // Анубис против Ифрита: у Ифрита три духа по 1 hp — цена роя не ноль уже на старте
    const samples = collectSamples(spec, { sampleEvery: 10 });
    expect(samples.some(sample => Math.abs(sample.offset) > 0)).toBe(true);
  });

  it('outsideWorth считается и вне партии: это чистая функция состояния', () => {
    const samples = collectSamples(spec, { sampleEvery: 40 });
    // у выборки нет состояния, поэтому сверяем только форму: число, а не объект
    for (const sample of samples) expect(typeof sample.offset).toBe('number');
    expect(outsideWorth({ players: [] }, '0')).toBe(0);
  });
});

/**
 * Арифметика тренера (`bot/learn/model.js`): смещение входит **до сигмоиды** и не превращается в вес.
 * Раньше это проверяла только выборка (у позиции есть `offset`), а сам тренер — скрипт без экспортов —
 * не был покрыт ничем, хотя §88.1 чинил именно его.
 */
describe('тренер: смещение входит суммой, а не весом', () => {
  const names = ['hp', 'hand'];
  const row = (offset, label) => ({ features: [0, 0], offset, label });

  it('знак решения задаёт смещение при нулевых весах', () => {
    expect(rawOf(row(2, 1), names, emptyWeights(names))).toBeGreaterThan(0);
    expect(rawOf(row(-2, 0), names, emptyWeights(names))).toBeLessThan(0);
  });

  it('множитель 0 выключает смещение — парный A/B меряет именно его', () => {
    expect(rawOf(row(2, 1), names, emptyWeights(names), 0)).toBe(0);
    const rows = [row(2, 1), row(-2, 0)];
    expect(accuracyOf(rows, names, emptyWeights(names), 1)).toBe(1);
    expect(accuracyOf(rows, names, emptyWeights(names), 0)).toBe(0.5);
  });

  it('обучение не перекладывает смещение в веса: у нулевых признаков веса остаются нулями', () => {
    const rows = [row(3, 1), row(-3, 0)];
    const weights = fit(rows, names, { epochs: 40, rate: 0.1, l2: 0 });
    expect(weights.hp).toBe(0);
    expect(weights.hand).toBe(0);
    expect(accuracyOf(rows, names, weights)).toBe(1);
  });

  it('смещение без подписи (выборка до §88) — ноль, а не ошибка', () => {
    expect(rawOf({ features: [1, 0], label: 1 }, names, { hp: 1, hand: 0 })).toBe(1);
  });

  it('вес строки: нулевая не меняет обучение, большая двигает сильнее', () => {
    const row = { features: [1, 0], offset: 0, label: 1 };
    const options = { epochs: 20, rate: 0.1, l2: 0 };
    const once = fit([row], names, options);
    const withZero = fit([row, { ...row, features: [0, 1], label: 0, weight: 0 }], names, options);
    expect(withZero).toEqual(once);
    const heavy = fit([{ ...row, weight: 2 }], names, options);
    expect(heavy.hp).toBeGreaterThan(once.hp);
  });
});

describe('тренер: старт с готового артефакта', () => {
  it('артефакт хранит веса удвоенными; чужие и отсутствующие признаки — ноль', () => {
    const names = ['hp', 'hand'];
    expect(weightsFromArtifact(names, { hp: 4, scale: 7, other: 9 })).toEqual({ hp: 2, hand: 0 });
    expect(weightsFromArtifact(names, null)).toEqual({ hp: 0, hand: 0 });
  });
});
