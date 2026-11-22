import { describe, expect, it } from 'vitest';
import { placementGuardValue } from '../../../bot/play/actionFeatures.js';
import { placementWeight } from '../../../bot/play/decide.js';
import { createState, fighter } from '../../fixtures/state.js';

/**
 * Расстановка тел: помощник — это перекрытие подходов к своему герою, а не «куда попало». Наблюдение
 * владельца (`game_mwrr752u_wu47pm`): три духа Ифрита встали в пустой угол области, а единственный проход
 * к герою, рядом с которым стояли вороны, остался свободным. Причина была в перечислении вариантов — всем
 * клеткам давался один вес, то есть расстановка была случайной.
 *
 * Карта: короткая дорога 1—2—3—4—5 (враг идёт четыре шага) и обход 1—6—7—8—9—5 (шесть шагов). Мои
 * клетки — лава (1, 2, 3, 6, 7), вражеские — лёд (4, 5, 8, 9).
 */
const corridorMap = {
  id: 'place-corridor',
  name: 'Place corridor',
  nodes: [
    { id: 1, neighbors: [2, 6], terrain: 'lava', heroStart: true, position: 1, x: 0, y: 0 },
    { id: 2, neighbors: [1, 3], terrain: 'lava', x: 1, y: 0 },
    { id: 3, neighbors: [2, 4], terrain: 'lava', x: 2, y: 0 },
    { id: 4, neighbors: [3, 5, 8], terrain: 'ice', x: 3, y: 0 },
    { id: 5, neighbors: [4, 9], terrain: 'ice', heroStart: true, position: 2, x: 4, y: 0 },
    { id: 6, neighbors: [1, 7], terrain: 'lava', x: 0, y: 1 },
    { id: 7, neighbors: [6, 8], terrain: 'lava', x: 1, y: 1 },
    { id: 8, neighbors: [7, 9, 4], terrain: 'ice', x: 2, y: 1 },
    { id: 9, neighbors: [8, 5], terrain: 'ice', x: 3, y: 1 },
  ],
};

const zone = cards => ({ visibility: [], cards: [...cards] });

const unit = (id, type, cell, hp, extra = {}) => ({
  ...fighter({ id, name: id, type, currentPosition: cell, currentHp: hp, ...extra }),
  startHp: hp,
});

/** Партия в расстановке: мой герой уже на номерной клетке, духи ещё на полке. */
const placeState = () =>
  createState({
    hook: 'gameStart',
    map: corridorMap,
    players: [
      {
        id: '0',
        name: 'Мой',
        order: 1,
        team: 'A',
        heroId: 'ifrit',
        placementReady: false,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [
          unit('ifrit', 'hero', 1, 15, { attackRange: 3 }),
          unit('ash_1', 'assistant', null, 1, { group: 'ash' }),
          unit('ash_2', 'assistant', null, 1, { group: 'ash' }),
        ],
      },
      {
        id: '1',
        name: 'Чужой',
        order: 2,
        team: 'B',
        heroId: 'anubis',
        placementReady: false,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [unit('rival', 'hero', 5, 15, { attackRange: 1 })],
      },
    ],
  });

const ash = state => state.players[0].fighters.find(entry => entry.id === 'ash_1');
const hero = state => state.players[0].fighters.find(entry => entry.id === 'ifrit');

describe('расстановка: тело на подходе, а не в пустом углу', () => {
  it('перекрытие считается от номерной клетки врага к номерной клетке героя', () => {
    const state = placeState();

    // тела в узком месте короткой дороги заставляют врага идти обходом
    expect(placementGuardValue(state, '0', 3)).toBeGreaterThan(0);
    // обходная ветка врагу не мешает: короткая дорога открыта
    expect(placementGuardValue(state, '0', 6)).toBe(0);
    expect(placementGuardValue(state, '0', 7)).toBe(0);
    // своя номерная клетка перекрытием не считается
    expect(placementGuardValue(state, '0', 1)).toBe(0);
  });

  it('вес клетки на короткой дороге выше, чем в тупике', () => {
    const state = placeState();
    const weights = { place: 1, pick: 1 };

    const chokepoint = placementWeight(state, '0', ash(state), 3, weights);
    const nearHero = placementWeight(state, '0', ash(state), 2, weights);
    const deadEnd = placementWeight(state, '0', ash(state), 6, weights);

    expect(chokepoint).toBeGreaterThan(deadEnd);
    expect(nearHero).toBeGreaterThan(deadEnd);
    expect(deadEnd).toBe(1);
  });

  it('герой ставится движком на номерную клетку: его вес не меняется', () => {
    const state = placeState();

    expect(placementWeight(state, '0', hero(state), 3, { place: 1 })).toBe(1);
  });

  it('ген `place` выключен — прежняя расстановка «всем по единице»', () => {
    const state = placeState();
    const weights = { place: 0 };

    for (const cellId of [1, 2, 3, 6, 7]) {
      expect(placementWeight(state, '0', ash(state), cellId, weights)).toBe(1);
    }
  });

  it('дальняя клетка области дешевле: тело, идущее к бою два хода, не перекрытие', () => {
    const state = placeState();
    const weights = { place: 1 };

    // 7 — два шага от героя (ещё не «далеко»), 8 — три (но у 8 нет моей стихии и она чужая)
    expect(placementWeight(state, '0', ash(state), 7, weights)).toBe(1);
    expect(placementGuardValue(state, '0', 7)).toBe(0);
  });
});
