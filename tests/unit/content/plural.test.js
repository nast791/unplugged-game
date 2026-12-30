import { describe, expect, it } from 'vitest';
import { plural } from '#shared/helpers/plural.js';

describe('plural: русское согласование числа', () => {
  it('даёт «клетку / клетки / клеток» для разных чисел', () => {
    const forms = ['клетку', 'клетки', 'клеток'];

    expect(plural(1, ...forms)).toBe('клетку');
    expect(plural(2, ...forms)).toBe('клетки');
    expect(plural(3, ...forms)).toBe('клетки');
    expect(plural(5, ...forms)).toBe('клеток');
    expect(plural(0, ...forms)).toBe('клеток');
  });

  it('учитывает 11–14 и двадцатые', () => {
    const forms = ['клетку', 'клетки', 'клеток'];

    expect(plural(11, ...forms)).toBe('клеток');
    expect(plural(12, ...forms)).toBe('клеток');
    expect(plural(14, ...forms)).toBe('клеток');
    expect(plural(21, ...forms)).toBe('клетку');
    expect(plural(22, ...forms)).toBe('клетки');
    expect(plural(25, ...forms)).toBe('клеток');
  });
});
