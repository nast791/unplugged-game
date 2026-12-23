import { describe, expect, it } from 'vitest';
import { seoTitleOf } from '../../../app/composables/ui/useSeoTitle.js';

describe('заголовок вкладки', () => {
  it('по умолчанию берёт заголовок из маршрута', () => {
    expect(seoTitleOf('Лобби')).toBe('Лобби');
    expect(seoTitleOf('  Достижения  ')).toBe('Достижения');
  });

  it('динамический заголовок перекрывает маршрут', () => {
    expect(seoTitleOf('Партия', 'Расстановка')).toBe('Расстановка');
    expect(seoTitleOf('Партия', '')).toBe('Партия');
  });

  it('пустые значения дают пустую строку', () => {
    expect(seoTitleOf('', '')).toBe('');
    expect(seoTitleOf(null, null)).toBe('');
  });
});
