import { describe, expect, it } from 'vitest';
import {
  BODY_GENES,
  BODY_KEYS,
  GENOME_HEROES,
  HERO_KEYS,
  genomeProblems,
  roleOf,
} from '../../../bot/play/genome.js';
import { HERO_GENES, genesOf, weightsFor } from '../../../bot/play/policy.js';

describe('геном: схема и полнота', () => {
  it('у каждого героя все 121 ключ и ни одного лишнего', () => {
    expect(HERO_KEYS).toHaveLength(121);
    for (const heroId of GENOME_HEROES) {
      expect(genomeProblems(HERO_GENES[heroId], HERO_KEYS), heroId).toEqual([]);
    }
  });

  it('у каждого тела все 18 ключей, группы совпадают с пулом', () => {
    expect(BODY_KEYS).toHaveLength(18);
    expect(Object.keys(BODY_GENES).sort()).toEqual(['amat', 'ash', 'crow', 'harpies', 'toto']);
    for (const [group, genes] of Object.entries(BODY_GENES)) {
      expect(genomeProblems(genes, BODY_KEYS), group).toEqual([]);
    }
  });

  it('набор героя — проекция текущего `greedy`: числа совпадают с политикой', () => {
    for (const heroId of GENOME_HEROES) {
      const genes = genesOf(heroId);
      const plain = weightsFor('greedy', { heroId, hand: 3, canDraw: true });
      expect(genes.attack).toBe(plain.attack);
      expect(genes.step).toBe(plain.step);
      expect(genes.hold).toBe(plain.hold ?? genes.hold);
      expect(genes.swapHero).toBe(plain.swapHero);
      expect(genes.swapBody).toBe(plain.swapBody);
      // ветки: три числа из одного `draw` и два из `card`
      expect(genes.cardAttack).toBe(weightsFor('greedy', { heroId, canAttack: true, hand: 3 }).card);
      expect(genes.cardIdle).toBe(weightsFor('greedy', { heroId, canAttack: false, hand: 3 }).card);
      expect(genes.drawStarving).toBe(16);
    }
  });

  it('роль возвращает набор, неизвестная — падает громко', () => {
    expect(genesOf('ifrit')).toBe(HERO_GENES.ifrit);
    expect(genesOf('ifrit', 'body:ash')).toBe(BODY_GENES.ash);
    expect(() => genesOf('нет-такого')).toThrow();
    expect(() => genesOf('ifrit', 'body:нет')).toThrow();
    expect(() => genesOf('ifrit', 'неведомая')).toThrow();
  });

  it('роль бойца: герой — `hero`, тело — `body:<группа>` из пака', () => {
    expect(roleOf({ type: 'hero', id: 'dorothy' })).toBe('hero');
    expect(roleOf({ type: 'assistant', id: 'toto', group: 'toto' })).toBe('body:toto');
    expect(roleOf({ type: 'assistant', id: 'ash0', group: 'ash' })).toBe('body:ash');
    // роль уже сейчас даёт набор тела
    expect(genesOf('ifrit', roleOf({ type: 'assistant', id: 'ash0', group: 'ash' }))).toBe(
      BODY_GENES.ash,
    );
    // тело в движении читает свои 18 ключей (M6), а всё остальное берёт у героя
    const withRole = weightsFor('greedy', {
      heroId: 'ifrit',
      hand: 3,
      canDraw: true,
      role: 'body:ash',
    });
    const without = weightsFor('greedy', { heroId: 'ifrit', hand: 3, canDraw: true });
    expect(withRole.stepAway).toBe(BODY_GENES.ash.stepAway);
    expect(withRole.guard).toBe(BODY_GENES.ash.guard);
    expect(withRole.attack).toBe(without.attack);
  });
});
