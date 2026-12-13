import { describe, expect, it } from 'vitest';
import { heroes, statuses, terrains } from '../../../server/content/index.js';

/**
 * Теги и метки карт — данные героя: пак объявляет теги объектами (`tags: [{ id, name }]`) и получает
 * человеческие названия для фильтров, а карты ставят только `id`. Земли и статусы карт выводятся из
 * её правил (сервер, `cardFacets`) — эти тесты ловят опечатку в метке и незнакомую землю/статус.
 */
describe('метки карт: теги заводит пак героя', () => {
  it('у каждого тега есть id и человеческое имя', () => {
    for (const hero of Object.values(heroes)) {
      for (const tag of hero.tags ?? []) {
        expect(typeof tag.id, `${hero.id}: у тега нет id`).toBe('string');
        expect(tag.id.length, `${hero.id}: пустой id тега`).toBeGreaterThan(0);
        expect(typeof tag.name, `${hero.id}/${tag.id}: у тега нет имени`).toBe('string');
        expect(tag.name.trim().length, `${hero.id}/${tag.id}: пустое имя тега`).toBeGreaterThan(0);
      }
    }
  });

  it('id тегов не повторяются в паке', () => {
    for (const hero of Object.values(heroes)) {
      const ids = (hero.tags ?? []).map(tag => tag.id);
      expect(new Set(ids).size, `${hero.id}: повторяется id тега`).toBe(ids.length);
    }
  });

  it('карта не использует тег, которого герой не объявил', () => {
    for (const hero of Object.values(heroes)) {
      const declared = new Set((hero.tags ?? []).map(tag => tag.id));
      for (const card of hero.cards ?? []) {
        for (const tag of card.tags ?? []) {
          expect(declared.has(tag), `${hero.id}/${card.id}: тег «${tag}» не объявлен в паке`).toBe(
            true,
          );
        }
      }
    }
  });

  it('объявленный тег героя действительно кем-то используется', () => {
    for (const hero of Object.values(heroes)) {
      for (const tag of hero.tags ?? []) {
        const used = (hero.cards ?? []).some(card => (card.tags ?? []).includes(tag.id));
        expect(used, `${hero.id}: тег «${tag.id}» объявлен, но ни одна карта его не ставит`).toBe(
          true,
        );
      }
    }
  });
});

describe('земли и статусы карт выводятся из правил', () => {
  it('земли карты известны палитре земель', () => {
    for (const hero of Object.values(heroes)) {
      for (const card of hero.cards ?? []) {
        for (const terrain of card.terrains ?? []) {
          expect(terrains[terrain], `${hero.id}/${card.id}: неизвестная земля «${terrain}»`).toBeTruthy();
        }
      }
    }
  });

  it('статусы карты известны палитре статусов', () => {
    for (const hero of Object.values(heroes)) {
      for (const card of hero.cards ?? []) {
        for (const status of card.statuses ?? []) {
          expect(statuses[status], `${hero.id}/${card.id}: неизвестный статус «${status}»`).toBeTruthy();
        }
      }
    }
  });
});
