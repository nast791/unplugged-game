import { describe, expect, it } from 'vitest';
import { buildSeason } from '../../../server/builders.js';
import { season } from '../../../server/content/season/index.js';

/**
 * Сезон — контент: номер, название и описание лежат в `server/content/season`, лобби получает их
 * с сервера (`/api/content/season`). Здесь стережётся, что клиенту уходит ровно эта тройка полей.
 */
describe('сезон: контент', () => {
  it('у текущего сезона есть номер и название, описание — строка', () => {
    expect(Number.isInteger(season.number)).toBe(true);
    expect(season.number).toBeGreaterThan(0);
    expect(String(season.name).trim()).not.toBe('');
    expect(typeof season.description).toBe('string');
  });

  it('клиенту уходят номер, название и описание — и ничего лишнего', () => {
    const payload = buildSeason();

    expect(payload).toEqual({
      number: season.number,
      name: season.name,
      description: season.description,
    });
    expect(Object.keys(payload).sort()).toEqual(['description', 'name', 'number']);
  });
});
