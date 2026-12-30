import { describe, expect, it } from 'vitest';
import setup from '../../../server/api/content/setup.get.js';
import { heroes, selectableHeroes } from '../../../server/content/index.js';

/**
 * В лобби приходят все герои игрового пула: отдельного неиграбельного эталона нет.
 */
describe('выбор героев в лобби', () => {
  it('в реестре ровно пять играбельных героев', () => {
    expect(Object.keys(heroes).sort()).toEqual([
      'anubis',
      'dorothy',
      'eva',
      'ifrit',
      'snow-queen',
    ]);
    expect(Object.keys(selectableHeroes).sort()).toEqual(Object.keys(heroes).sort());
  });

  it('в лобби приходят все герои игры', () => {
    const ids = setup().heroes.map(hero => hero.id);

    expect(ids).toEqual(['anubis', 'dorothy', 'eva', 'ifrit', 'snow-queen']);
    expect(ids.every(id => heroes[id])).toBe(true);
  });
});
