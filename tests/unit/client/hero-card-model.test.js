import { describe, expect, it } from 'vitest';
import { heroCardModel, heroViewFromPack } from '../../../app/composables/heroes/useHeroCardModel.js';

/**
 * Модель карточки героя — общая для страницы героев и окна в партии (`buildHeroSummary` → модель,
 * живой режим добавляет состояние места). Проверяем то, ради чего она есть: боец — строка таблицы,
 * павший виден мёртвым, текущие числа отделены от паспортных, а счётчик предмета считает реально
 * собранное, а не запас пака.
 */

/** Сводка пака: Снежная королева (3 удара), две вороны по 2 hp, осколки счётчиком. */
const pack = {
  id: 'snow-queen',
  name: 'Снежная королева',
  lore: 'Лор',
  limitHand: 7,
  limitActions: 2,
  portrait: '/hero.webp',
  fighters: [
    {
      id: 'snow-queen',
      name: 'Снежная королева',
      type: 'hero',
      hp: 16,
      move: 2,
      attackRange: 3,
      count: 1,
      image: '/avatar-sq.webp',
    },
    {
      id: 'crow',
      name: 'Кристальная ворона',
      type: 'assistant',
      hp: 2,
      move: 3,
      attackRange: 1,
      count: 2,
      image: '/avatar-crow.webp',
    },
  ],
  items: [
    {
      id: 'shard',
      name: 'Осколки',
      count: 12,
      display: 'counter',
      state: 'collected',
      startState: 'ice',
      states: [
        { id: 'ice', label: 'отсутствуют', kind: 'icon', src: 'lucide:snowflake' },
        {
          id: 'collected',
          label: 'собраны',
          kind: 'icon',
          src: 'lucide:snowflake',
          color: '#BAE6FD',
        },
      ],
      description: 'Описание',
    },
  ],
  skill: { title: 'Вечная мерзлота', text: 'Текст' },
  terrainAffinity: ['ice'],
  statuses: ['frozen'],
};

/** Живое место из проекции: королева ранена и ослеплена, одна ворона пала. */
const player = {
  id: 'snow-queen',
  limitHand: 7,
  // эффект перебил лимит руки: карточка должна показать 5 и подсветить изменение
  handLimit: 5,
  fighters: [
    {
      id: 'snow-queen',
      name: 'Снежная королева',
      type: 'hero',
      currentHp: 9,
      startHp: 16,
      move: 2,
      attackRange: 3,
      statuses: { blinded: { until: 'turnEnd' } },
    },
    {
      id: 'crow_1',
      name: 'Кристальная ворона',
      type: 'assistant',
      group: 'crow',
      currentHp: 2,
      startHp: 2,
      move: 3,
      attackRange: 1,
    },
  ],
  lost: [
    {
      id: 'crow_2',
      name: 'Кристальная ворона',
      type: 'assistant',
      group: 'crow',
      currentHp: 0,
      startHp: 2,
      move: 3,
      attackRange: 1,
    },
  ],
  items: [
    { id: 'shard_1', group: 'shard', state: 'collected' },
    { id: 'shard_2', group: 'shard', state: 'collected' },
    { id: 'shard_3', group: 'shard', state: 'collected' },
  ],
};

describe('модель карточки героя: витрина', () => {
  const card = heroCardModel(heroViewFromPack(pack));

  it('каждая копия помощника — своя строка, числа по паспорту', () => {
    expect(card.fighters.map(row => row.id)).toEqual(['snow-queen', 'crow_1', 'crow_2']);
    expect(card.fighters[1]).toMatchObject({
      name: 'Кристальная ворона',
      group: 'crow',
      type: 'assistant',
      dead: false,
      hp: { current: 2, total: 2 },
      attack: { current: 1, base: 1 },
      move: { current: 3, base: 3 },
    });
  });

  it('предметы: витринное состояние и запас пака', () => {
    expect(card.items[0]).toMatchObject({
      id: 'shard',
      display: 'counter',
      count: 12,
      state: 'collected',
      startState: 'ice',
    });
  });

  it('герой без живого места: никого не объявляем павшим', () => {
    expect(card.fighters.every(row => row.dead === false)).toBe(true);
  });

  it('флажки витрины: лимит действий и лимит руки, без подсветки', () => {
    expect(card.flags).toEqual({
      actions: { value: 2, base: 2, changed: false },
      hand: { value: 7, base: 7, changed: false },
    });
  });
});

describe('модель карточки героя: живое место', () => {
  const card = heroCardModel(heroViewFromPack(pack), { live: player });

  it('раненый герой: текущее здоровье из общего, удар с поправкой на статус', () => {
    const hero = card.fighters[0];
    expect(hero.hp).toEqual({ current: 9, total: 16 });
    // «Ослепление» сводит дальность к 1, паспортная — 3
    expect(hero.attack).toEqual({ current: 1, base: 3 });
    expect(hero.move).toEqual({ current: 2, base: 2 });
    expect(hero.dead).toBe(false);
  });

  it('павший помощник остаётся строкой, но помечен мёртвым', () => {
    const fallen = card.fighters[2];
    expect(fallen).toMatchObject({
      id: 'crow_2',
      dead: true,
      hp: { current: 0, total: 2 },
    });
    expect(card.fighters[1].dead).toBe(false);
  });

  it('флажок лимита руки: текущее число из партии подсвечено как изменённое', () => {
    expect(card.flags.hand).toEqual({ value: 5, base: 7, changed: true });
    expect(card.flags.actions).toEqual({ value: 2, base: 2, changed: false });
  });

  it('флажок лимита действий: выданное в ходу число считается изменённым', () => {
    const boosted = heroCardModel(heroViewFromPack(pack), { live: player, actionsTotal: 4 });

    expect(boosted.flags.actions).toEqual({ value: 4, base: 2, changed: true });
  });

  it('счётчик показывает реально собранные осколки, а не запас пака', () => {
    expect(card.items[0]).toMatchObject({ count: 3, state: 'collected' });
  });

  it('пустой счётчик возвращается в стартовое состояние', () => {
    const empty = heroCardModel(heroViewFromPack(pack), {
      live: { ...player, items: [] },
    });
    expect(empty.items[0]).toMatchObject({ count: 0, state: 'ice' });
  });

  it('обычный предмет берёт состояние живой копии', () => {
    const packWithShroud = {
      ...pack,
      items: [
        {
          id: 'shroud',
          name: 'Пелена',
          count: 1,
          state: 'active',
          states: [
            { id: 'active', label: 'активна' },
            { id: 'inactive', label: 'не активна' },
          ],
        },
      ],
    };
    const state = heroCardModel(heroViewFromPack(packWithShroud), {
      live: { ...player, items: [{ id: 'shroud', group: 'shroud', state: 'inactive' }] },
    });

    expect(state.items[0]).toMatchObject({ state: 'inactive', count: 1 });
  });
});
