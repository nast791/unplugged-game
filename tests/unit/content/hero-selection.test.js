import { describe, expect, it } from 'vitest';
import setup from '../../../server/api/content/setup.get.js';
import { heroes, selectableHeroes } from '../../../server/content/index.js';

/**
 * Медуза — эталон оригинала, в сезон она не идёт (`.docs/hero-balance.md` §7). Пак с картами остаётся
 * в реестре ради бота и замеров, а в лобби его быть не должно: там список выбора героев.
 */
describe('выбор героев в лобби', () => {
  it('эталон есть в реестре, но не в списке выбора', () => {
    expect(Object.keys(heroes).sort()).toEqual([
      'anubis',
      'dorothy',
      'eva',
      'ifrit',
      'medusa',
      'snow-queen',
    ]);
    expect(Object.keys(selectableHeroes)).not.toContain('medusa');
  });

  it('в лобби приходят все играбельные герои, кроме эталона', () => {
    const ids = setup().heroes.map(hero => hero.id);

    expect(ids).toEqual(['anubis', 'dorothy', 'eva', 'ifrit', 'snow-queen']);
    expect(ids.every(id => heroes[id])).toBe(true);
  });
});
