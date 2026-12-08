import { describe, expect, it } from 'vitest';
import tipsRoute from '../../../server/api/content/tips.get.js';
import { tips } from '../../../server/content/tips/index.js';

/**
 * Советы лобби — контент: строки лежат в `server/content/tips`, лобби получает их с сервера
 * (`/api/content/tips`). Здесь стережётся, что клиенту уходит ровно `items` из этих строк.
 */
describe('советы лобби: контент', () => {
  it('список не пуст и состоит из непустых строк без краевых пробелов', () => {
    expect(Array.isArray(tips)).toBe(true);
    expect(tips.length).toBeGreaterThan(0);

    for (const tip of tips) {
      expect(typeof tip).toBe('string');
      expect(tip.trim()).not.toBe('');
      expect(tip.trim()).toBe(tip);
    }
  });

  it('клиенту уходят строки контента и ничего лишнего', () => {
    const payload = tipsRoute();

    expect(payload).toEqual({ items: [...tips] });
    expect(Object.keys(payload)).toEqual(['items']);
  });
});
