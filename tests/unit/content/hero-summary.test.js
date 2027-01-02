import { describe, expect, it } from 'vitest';
import { heroes } from '../../../server/content/index.js';
import { buildDeck, buildHeroSummary, heroCosmeticOptions } from '../../../server/builders.js';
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
      // лимиты героя — часть карточки: рука и бюджет действий в ходу (сейчас 7 и 2 у всех)
      expect(summary.limitHand).toBeGreaterThan(0);
      expect(summary.limitActions).toBeGreaterThan(0);
      expect(summary.cards.length).toBeGreaterThan(0);
      // колода героя — ровно 30 копий (AGENTS §6), страница показывает это число игроку
      expect(summary.deckSize).toBe(30);
      expect(summary.fighters.every(fighter => fighter.hp >= 0 && fighter.move >= 0)).toBe(true);
    }
  });

  it('арт карты отдаётся адресом, а без объявления арта карта его не получает', () => {
    const guarded = buildHeroSummary(heroes.anubis).cards.find(card => card.id === 'anubis_01');
    expect(guarded.art).toBe(heroImageUrl('anubis', 'card-anubis_01.webp'));

    const plainCard = { id: 'test_plain', title: 'Без арта', type: 'attack', quantity: 2 };
    const plainSummary = buildHeroSummary({ ...heroes.anubis, cards: [plainCard] });
    expect(plainSummary.cards[0].art).toBeNull();

    const deck = buildDeck(heroes.anubis.cards, 'anubis');
    expect(deck.find(card => card.id === 'anubis_01').art).toBe(guarded.art);
    expect(buildDeck([plainCard], 'anubis').every(card => card.art === null)).toBe(true);
  });

  it('метки карт берутся из самого контента, а не выводятся из правил', () => {
    const promises = buildHeroSummary(heroes.ifrit).cards.find(card => card.id === 'ifrit_11');
    // «Три обещания»: лава задана явно, хотя в правилах terrain нет — раньше такой карты не было в фильтре
    expect(promises.terrains).toEqual(['lava']);

    const bite = buildHeroSummary(heroes.eva).cards.find(card => card.id === 'eva_02');
    expect(bite.statuses).toEqual(['blinded']);
  });

  it('кадры настроения героев отдаются окну итогов', () => {
    for (const id of ['eva', 'anubis', 'dorothy', 'ifrit', 'snow-queen']) {
      const summary = buildHeroSummary(heroes[id]);

      expect(summary.art.victory).toContain(`/api/content/heroes/${id}/images/avatar-${id}-victory.webp`);
      expect(summary.art.defeat).toContain(`/api/content/heroes/${id}/images/avatar-${id}-defeat.webp`);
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
    // карточка показывает витринное состояние из пака, а не стартовое состояние партии
    expect(shard.state).toBe('collected');
    // стартовое состояние остаётся рядом: по нему живой режим считает собранные осколки
    expect(shard.startState).toBe('ice');

    const shroud = buildHeroSummary(heroes.anubis).items.find(item => item.id === 'shroud');
    expect(shroud.display).toBe(null);
    expect(shroud.states?.find(state => state.id === 'active')?.label).toBe('активна');
    // витринное состояние не задано — карточка берёт стартовое
    expect(shroud.state).toBe('active');
  });

  it('рубашка колоды отдаётся адресом, когда объявлена в паке', () => {
    const dorothy = buildHeroSummary(heroes.dorothy);
    expect(dorothy.cardBack).toBe(heroImageUrl('dorothy', 'card-back.webp'));

    const anubis = buildHeroSummary(heroes.anubis);
    expect(anubis.cardBack).toBe(heroImageUrl('anubis', 'card-back.webp'));

    const eva = buildHeroSummary(heroes.eva);
    expect(eva.cardBack).toBe(heroImageUrl('eva', 'card-back.webp'));

    const snowQueen = buildHeroSummary(heroes['snow-queen']);
    expect(snowQueen.cardBack).toBe(heroImageUrl('snow-queen', 'card-back.webp'));
  });

  it('косметика: базовые аватар и рубашка есть, финишеров пока нет', () => {
    for (const id of Object.keys(heroes)) {
      const summary = buildHeroSummary(heroes[id]);
      expect(summary.cosmetics.avatars[0]).toMatchObject({ id: 'default' });
      expect(summary.cosmetics.avatars[0].image).toContain(`/api/content/heroes/${id}/images/`);
      expect(summary.cosmetics.cardBacks[0]).toMatchObject({ id: 'default' });
      expect(summary.cosmetics.cardBacks[0].image).toContain(`/api/content/heroes/${id}/images/`);
      expect(summary.cosmetics.finishers).toEqual([]);
    }
  });

  it('дополнительные варианты косметики объявляет сам пак', () => {
    const pack = {
      ...heroes.dorothy,
      cosmetics: {
        avatars: [
          { id: 'reward', file: 'avatar-dorothy-2.webp', label: 'Награда' },
        ],
        cardBacks: [{ id: 'shop', file: 'card-back.webp', label: 'Магазин' }],
      },
    };
    const options = heroCosmeticOptions(pack);

    expect(options.avatars.map(option => option.id)).toEqual(['default', 'reward']);
    expect(options.cardBacks.map(option => option.id)).toEqual(['default', 'shop']);
    expect(options.avatars[1]).toMatchObject({
      label: 'Награда',
      image: heroImageUrl('dorothy', 'avatar-dorothy-2.webp'),
    });
    expect(options.finishers).toEqual([]);
  });

  it('у Анубиса в настройках есть дополнительные аватары', () => {
    const avatars = buildHeroSummary(heroes.anubis).cosmetics.avatars;
    expect(avatars.map(option => option.id)).toEqual(['default', 'scarab', 'shadow']);
    expect(avatars[1].image).toBe(heroImageUrl('anubis', 'avatar-anubis-2.webp'));
    expect(avatars[2].image).toBe(heroImageUrl('anubis', 'avatar-anubis-3.webp'));
  });

  it('у Евы в настройках есть второй аватар', () => {
    const avatars = buildHeroSummary(heroes.eva).cosmetics.avatars;
    expect(avatars.map(option => option.id)).toEqual(['default', 'grumpy']);
    expect(avatars[1].image).toBe(heroImageUrl('eva', 'avatar-eva-2.webp'));
  });

  it('отдаёт номер героя: по нему сетка страницы героев расставляет гексы', () => {
    expect(buildHeroSummary(heroes.dorothy).num).toBe(1);
    expect(buildHeroSummary(heroes.anubis).num).toBe(4);
  });

  it('неизвестный пак — null, а не пустая карточка', () => {
    expect(buildHeroSummary(undefined)).toBe(null);
    expect(buildHeroSummary(null)).toBe(null);
  });
});
