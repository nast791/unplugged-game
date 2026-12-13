import { describe, expect, it } from 'vitest';
import { buildHeroSummary } from '../../../server/builders.js';
import { heroes } from '../../../server/content/index.js';

/**
 * «Тактика» — контент пака, а не вывод из карт: у каждого играбельного героя есть роль и ключевые
 * стратегии. Тексты правит автор пака (`.docs/hero-algorithm.md`), тест держит форму и провода в сводку.
 */
const playable = Object.values(heroes).filter(hero => hero.num != null);

describe('тактика героя в паке', () => {
  it('у каждого играбельного героя есть тактика', () => {
    expect(playable.length).toBeGreaterThan(0);

    for (const hero of playable) {
      expect(hero.tactics, `${hero.id}: нет tactics`).toBeTruthy();
      expect(typeof hero.tactics.role, `${hero.id}: нет роли`).toBe('string');
      expect(hero.tactics.role.trim().length, `${hero.id}: пустая роль`).toBeGreaterThan(0);
      expect(Array.isArray(hero.tactics.strategies), `${hero.id}: strategies не массив`).toBe(true);
      expect(hero.tactics.strategies.length, `${hero.id}: мало стратегий`).toBeGreaterThan(0);
    }
  });

  it('у стратегии есть id, заголовок и текст, id не повторяются', () => {
    for (const hero of playable) {
      const ids = new Set();

      for (const strategy of hero.tactics.strategies) {
        expect(typeof strategy.id, `${hero.id}: у стратегии нет id`).toBe('string');
        expect(ids.has(strategy.id), `${hero.id}: повторяется стратегия «${strategy.id}»`).toBe(false);
        ids.add(strategy.id);

        expect(typeof strategy.title, `${hero.id}/${strategy.id}: нет заголовка`).toBe('string');
        expect(strategy.title.trim().length, `${hero.id}/${strategy.id}: пустой заголовок`).toBeGreaterThan(0);
        expect(typeof strategy.text, `${hero.id}/${strategy.id}: нет текста`).toBe('string');
        expect(strategy.text.trim().length, `${hero.id}/${strategy.id}: пустой текст`).toBeGreaterThan(0);
      }
    }
  });

  it('сводка отдаёт тактику и сложность героя', () => {
    for (const hero of playable) {
      const summary = buildHeroSummary(hero);

      expect(summary.tactics).toEqual(hero.tactics);
      expect(summary.difficulty).toBe(hero.difficulty);
    }
  });
});
