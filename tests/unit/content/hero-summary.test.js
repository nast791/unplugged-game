import { describe, expect, it } from 'vitest';
import { heroes } from '../../../server/content/index.js';
import { buildHeroSummary } from '../../../server/builders.js';
import { heroImageUrl } from '../../../server/utils.js';

/**
 * Карточка героя для `/heroes` и окна в партии: карточка живёт контентом, поэтому проверяем не один пак,
 * а все — новый герой должен появляться в ней сам, без правок клиента.
 */
describe('buildHeroSummary', () => {
  it('на каждый пак отдаёт числа, бойцов, карты и размер колоды', () => {
    const ids = Object.keys(heroes);
    expect(ids.length).toBeGreaterThan(0);

    for (const id of ids) {
      const summary = buildHeroSummary(heroes[id]);
      expect(summary.id).toBe(id);
      expect(summary.name).toBeTruthy();
      expect(summary.lore).toBeTruthy();
      expect(summary.fighters.some(fighter => fighter.type === 'hero')).toBe(true);
      expect(summary.cards.length).toBeGreaterThan(0);
      // колода героя — ровно 30 копий (AGENTS §6), страница показывает это число игроку
      expect(summary.deckSize).toBe(30);
      expect(summary.fighters.every(fighter => fighter.hp >= 0 && fighter.move >= 0)).toBe(true);
    }
  });

  it('правила карт наружу не уходят: странице нужны только тексты', () => {
    for (const pack of Object.values(heroes)) {
      const summary = buildHeroSummary(pack);
      expect(summary.cards.every(card => !('rules' in card) && !('effects' in card))).toBe(true);
    }
  });

  it('умение и земли переносятся, если они есть в паке', () => {
    const anubis = buildHeroSummary(heroes.anubis);
    expect(anubis.skill?.title).toBeTruthy();
    expect(anubis.skill?.text).toBeTruthy();
    expect(anubis.terrainAffinity).toContain('desert');
  });

  it('статусы, которые герой накладывает, собираются из правил карт и умения', () => {
    expect(buildHeroSummary(heroes.eva).statuses).toContain('blinded');
    expect(buildHeroSummary(heroes['snow-queen']).statuses).toContain('frozen');
    expect(buildHeroSummary(heroes.anubis).statuses).toEqual([]);
  });

  it('предметы отдают счётчик, состояния и условие', () => {
    const shard = buildHeroSummary(heroes['snow-queen']).items.find(item => item.id === 'shard');
    expect(shard.display).toBe('counter');
    expect(shard.count).toBe(12);
    expect(shard.states?.find(state => state.id === 'collected')?.label).toBe('собраны');
    expect(shard.description).toBeTruthy();

    const shroud = buildHeroSummary(heroes.anubis).items.find(item => item.id === 'shroud');
    expect(shroud.display).toBe(null);
    expect(shroud.states?.find(state => state.id === 'active')?.label).toBe('активна');
  });

  it('рубашка колоды отдаётся адресом, когда объявлена в паке', () => {
    const dorothy = buildHeroSummary(heroes.dorothy);
    expect(dorothy.cardBack).toBe(heroImageUrl('dorothy', 'card-back.webp'));

    const anubis = buildHeroSummary(heroes.anubis);
    expect(anubis.cardBack).toBe(null);
  });

  it('отдаёт номер героя: по нему сетка страницы героев расставляет гексы', () => {
    expect(buildHeroSummary(heroes.dorothy).num).toBe(1);
    expect(buildHeroSummary(heroes.anubis).num).toBe(4);
    // у эталона номера нет — такой герой в сетке встаёт в конец по алфавиту
    expect(buildHeroSummary(heroes.medusa).num).toBe(null);
  });

  it('неизвестный пак — null, а не пустая карточка', () => {
    expect(buildHeroSummary(undefined)).toBe(null);
    expect(buildHeroSummary(null)).toBe(null);
  });
});
