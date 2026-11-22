import { describe, expect, it } from 'vitest';
import { heroes } from '../../../server/content/index.js';

/**
 * id карт идут подряд: `ifrit_01` … `ifrit_NN` без пропусков и повторов.
 *
 * Правило владельца: удалили карту — на её место встаёт другая с тем же номером, дыры не остаётся.
 * Так было у Ифрита: после удаления карты пропал `ifrit_09`, номера шли 01–08 и 10–15, и перенумерация
 * тянулась через паспорт, тесты и документацию. У Дороти было два пропуска (10 и 12) — закрыты так же.
 */
describe('id карт идут по порядку', () => {
  for (const [heroId, pack] of Object.entries(heroes)) {
    it(`${heroId}: номера ${heroId}_01…_NN без пропусков`, () => {
      const numbers = (pack.cards ?? []).map(card => {
        const match = new RegExp(`^${heroId}_(\\d{2})$`).exec(String(card.id));
        expect(match, `карта "${card.id}" в паке ${heroId} не вида ${heroId}_NN`).not.toBeNull();
        return Number(match[1]);
      });

      expect(numbers.length).toBeGreaterThan(0);
      // ровно 1, 2, 3 … по числу карт: ни пропуска, ни повтора
      expect([...numbers].sort((left, right) => left - right)).toEqual(
        numbers.map((_, index) => index + 1),
      );
    });
  }
});
