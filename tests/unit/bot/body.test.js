import { describe, expect, it } from 'vitest';
import {
  aliveSiblings,
  bodyValueOf,
  deathEnabledCards,
  tiedCardsRemaining,
} from '../../../bot/play/body.js';
import { createState } from '../../fixtures/state.js';

const zone = cards => ({ visibility: [], cards });

const fighter = (id, type, cell, hp, extra = {}) => ({
  id,
  name: id,
  type,
  move: 2,
  attackRange: 1,
  currentHp: hp,
  hp,
  currentPosition: cell,
  ...extra,
});

const stateOf = ({ totoHp = 6, ashCount = 2, hand = [] } = {}) =>
  createState({
    map: {
      id: 'm',
      nodes: [
        { id: 1, neighbors: [2], terrain: 'field' },
        { id: 2, neighbors: [1, 3], terrain: 'field' },
        { id: 3, neighbors: [2, 4], terrain: 'field' },
        { id: 4, neighbors: [3], terrain: 'field' },
      ],
    },
    players: [
      {
        id: '0',
        order: 1,
        heroId: 'ifrit',
        placementReady: true,
        deck: zone([
          // «Пепельная стая» привязана к духам — две копии в колоде
          { id: 'ifrit_06' },
          { id: 'ifrit_06' },
          { id: 'ifrit_01' },
        ]),
        hand: zone(hand),
        discard: zone([]),
        fighters: [
          fighter('ifrit', 'hero', 1, 15),
          ...Array.from({ length: ashCount }, (_, index) =>
            fighter(`ash${index}`, 'assistant', 2 + index, 1, { group: 'ash' }),
          ),
        ],
      },
      {
        id: '1',
        order: 2,
        heroId: 'dorothy',
        placementReady: true,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [fighter('dorothy', 'hero', 4, 13)],
      },
    ],
  });

describe('ценность тела (M6)', () => {
  it('привязанные карты считаются по руке и колоде', () => {
    const state = stateOf();
    expect(tiedCardsRemaining(state, '0', 'ash')).toBe(2);
    expect(tiedCardsRemaining(state, '0', 'toto')).toBe(0);
  });

  it('сестры и карты, усиливающиеся от пустой группы', () => {
    expect(aliveSiblings(stateOf({ ashCount: 3 }), '0', 'ash')).toBe(3);
    expect(aliveSiblings(stateOf({ ashCount: 1 }), '0', 'ash')).toBe(1);
    // «Зов пепла» (ifrit_04) усиливается при нуле духов — в руке он даёт `enabled`
    expect(deathEnabledCards(stateOf({ hand: [{ id: 'ifrit_04' }] }), '0', 'ash')).toBe(1);
    expect(deathEnabledCards(stateOf(), '0', 'ash')).toBe(0);
  });

  it('последний дух дороже одного из трёх, а дух с 1 hp — дешёвое тело', () => {
    const many = stateOf({ ashCount: 3 });
    const last = stateOf({ ashCount: 1 });
    const spirit = many.players[0].fighters[1];

    const manyValue = bodyValueOf(many, '0', spirit);
    const lastValue = bodyValueOf(last, '0', last.players[0].fighters[1]);
    expect(lastValue).toBeGreaterThan(manyValue);
    expect(manyValue).toBeGreaterThan(0);
  });

  it('без набора тела ценность не падает в ноль (запасная формула)', () => {
    const state = stateOf();
    const hero = state.players[1].fighters[0];
    expect(bodyValueOf(state, '1', hero)).toBeGreaterThan(0);
  });

  it('гибель вороны кормит сброс: у Снежной тело дешевле, чем у чужого пака', () => {
    // одно и то же тело (ворона, 2 hp) у двух героев: у королевы `lost`-правило сбрасывает верхнюю карту
    // колоды и двигает её счётчик осколков, у Ифрита такого правила нет
    const crowState = heroId => {
      const state = stateOf();
      state.players[0].heroId = heroId;
      state.players[0].fighters[1] = fighter('crow0', 'assistant', 2, 2, { group: 'crow' });
      return state;
    };

    const snow = crowState('snow-queen');
    const ifrit = crowState('ifrit');
    const crow = state => state.players[0].fighters[1];

    expect(bodyValueOf(snow, '0', crow(snow))).toBeLessThan(
      bodyValueOf(ifrit, '0', crow(ifrit)),
    );
  });
});
