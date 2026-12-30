import { describe, expect, it } from 'vitest';
import { validateHeroCosmetics } from '../../../server/hero-cosmetics.js';

describe('проверка косметики героев в профиле', () => {
  it('принимает базовые варианты героев', () => {
    expect(
      validateHeroCosmetics({
        avatars: { anubis: 'default' },
        cardBacks: { dorothy: 'default' },
      }),
    ).toEqual({
      avatars: { anubis: 'default' },
      cardBacks: { dorothy: 'default' },
    });
  });

  it('отклоняет неизвестный раздел, героя и вариант', () => {
    expect(() => validateHeroCosmetics({ finishers: {} })).toThrow(/раздел/);
    expect(() => validateHeroCosmetics({ avatars: { unknown: 'default' } })).toThrow(/герой/);
    expect(() => validateHeroCosmetics({ avatars: { anubis: 'missing' } })).toThrow(/вариант/);
  });

  it('отклоняет необъектную форму', () => {
    expect(() => validateHeroCosmetics(null)).toThrow();
    expect(() => validateHeroCosmetics([])).toThrow();
    expect(() => validateHeroCosmetics({ avatars: [] })).toThrow();
  });
});
