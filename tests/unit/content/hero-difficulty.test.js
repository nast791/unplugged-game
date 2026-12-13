import { describe, expect, it } from 'vitest';
import { heroes } from '../../../server/content/index.js';
import { suggestedHeroDifficulty } from '../../../shared/helpers/heroDifficulty.js';

/**
 * Сложность героя — данные пака (`difficulty`, 1–5): 1 — лёгкий в освоении и игре, 5 — сложный.
 * Считается из структуры пака (`shared/helpers/heroDifficulty.js`, рубрика — `.docs/hero-algorithm.md` §5).
 *
 * Сторож держит две вещи: поле заполнено и в диапазоне, и цифра в паке не расходится с расчётом больше
 * чем на единицу. Вторая проверка ловит забытый пересчёт после правки умения, характеристик или карт:
 * в сообщении видны метрики, из которых вышел балл.
 */
describe('сложность героя', () => {
  it('у каждого пака целое число от 1 до 5', () => {
    for (const hero of Object.values(heroes)) {
      expect(Number.isInteger(hero.difficulty), `${hero.id}: difficulty не целое`).toBe(true);
      expect(hero.difficulty, `${hero.id}: difficulty ниже 1`).toBeGreaterThanOrEqual(1);
      expect(hero.difficulty, `${hero.id}: difficulty выше 5`).toBeLessThanOrEqual(5);
    }
  });

  it('цифра в паке не расходится с расчётом больше чем на 1', () => {
    for (const hero of Object.values(heroes)) {
      const { value, metrics } = suggestedHeroDifficulty(hero);
      const message =
        `${hero.id}: difficulty ${hero.difficulty}, расчёт ${value} ` +
        `(raw ${metrics.raw}: правил ${metrics.rules}, фактов ${metrics.facts}, ` +
        `эффектов ${metrics.actions}, сверх базы ${metrics.exoticFacts}+${metrics.exoticActions}, ` +
        `состояний ${metrics.stateful}, исключений ${metrics.exceptions}, решений ${metrics.choices}) — ` +
        'пересмотри сложность после правки умения/карт';

      expect(Math.abs(hero.difficulty - value), message).toBeLessThanOrEqual(1);
    }
  });
});
