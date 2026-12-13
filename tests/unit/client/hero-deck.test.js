import { describe, expect, it } from 'vitest';
import {
  deckCopiesWhere,
  deckStats,
  filterDeckCards,
  matchesDeckFilters,
} from '../../../shared/helpers/heroDeck.js';

/**
 * Колода героя: статистика взвешена по копиям (как сводка колод), фильтры считают копии и складываются
 * по «И», а порядок карт при фильтрации остаётся по типам.
 */
const cards = [
  { id: 'a1', type: 'attack', value: 3, quantity: 3, tags: ['shard'], terrains: [], statuses: [] },
  {
    id: 'd1',
    type: 'defense',
    value: 2,
    quantity: 2,
    tags: [],
    terrains: ['ice'],
    statuses: [],
  },
  {
    id: 'h1',
    type: 'hybrid',
    value: 4,
    quantity: 1,
    tags: ['shard'],
    terrains: ['ice'],
    statuses: [],
  },
  {
    id: 'e1',
    type: 'effect',
    value: 0,
    quantity: 4,
    tags: [],
    terrains: [],
    statuses: ['frozen'],
  },
];

describe('статистика колоды', () => {
  it('всего копий и уникальных карт', () => {
    expect(deckStats(cards)).toMatchObject({ total: 10, unique: 4 });
  });

  it('средняя атака — по атакам и гибридам, взвешенно по копиям', () => {
    // (3×3 + 4×1) / 4 = 3.25
    expect(deckStats(cards).attack).toBeCloseTo(3.25);
  });

  it('средняя защита — по защитам и гибридам, взвешенно по копиям', () => {
    // (2×2 + 4×1) / 3 = 2.666…
    expect(deckStats(cards).defense).toBeCloseTo(8 / 3);
  });

  it('без карт средние — null, счётчики — нули', () => {
    expect(deckStats([])).toEqual({ total: 0, unique: 0, attack: null, defense: null });
  });
});

describe('фильтры колоды', () => {
  it('счётчик фильтра считает копии', () => {
    expect(deckCopiesWhere(cards, card => card.type === 'attack')).toBe(3);
    expect(deckCopiesWhere(cards, card => (card.tags ?? []).includes('shard'))).toBe(4);
  });

  it('тип, тег, земля и статус складываются по «И»', () => {
    const active = { type: 'hybrid', tag: 'shard', terrain: 'ice' };

    expect(matchesDeckFilters(cards[2], active)).toBe(true);
    expect(matchesDeckFilters(cards[0], active)).toBe(false);
    expect(matchesDeckFilters(cards[1], { status: 'frozen' })).toBe(false);
  });

  it('фильтр по бойцу: карта без `fighter` считается «любой»', () => {
    expect(matchesDeckFilters({ type: 'attack', fighter: 'hero' }, { fighter: 'hero' })).toBe(
      true,
    );
    expect(matchesDeckFilters({ type: 'effect' }, { fighter: 'any' })).toBe(true);
    expect(matchesDeckFilters({ type: 'attack', fighter: 'hero' }, { fighter: 'any' })).toBe(
      false,
    );
  });

  it('фильтрация сохраняет порядок типов и порядок пака внутри типа', () => {
    const filtered = filterDeckCards(cards, {}, ['attack', 'defense', 'hybrid', 'effect']);

    expect(filtered.map(card => card.id)).toEqual(['a1', 'd1', 'h1', 'e1']);
  });

  it('фильтр по типу оставляет только его карты', () => {
    const filtered = filterDeckCards(cards, { type: 'defense' }, [
      'attack',
      'defense',
      'hybrid',
      'effect',
    ]);

    expect(filtered.map(card => card.id)).toEqual(['d1']);
  });
});
