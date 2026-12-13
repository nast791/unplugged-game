/**
 * «Стужа в сердце» (snow-queen_05): защита 3; во время битвы противник сбрасывает 1 случайную
 * карту из руки, а защита растёт на её усиление. Тест проверяет сброс из руки оппонента,
 * прибавку усиления именно сброшенной карты, пустую руку и случайность выбора по сиду.
 */
import { describe, expect, it } from 'vitest';
import { runAction } from '#shared/publicApi.js';
import ifritCards from '../../../server/content/heroes/ifrit/cards.js';
import snowQueenCards from '../../../server/content/heroes/snow-queen/cards.js';
import { card, createState, discard, fighter, hand, PHASES, player } from '../../fixtures/state.js';

const card05 = snowQueenCards.find(entry => entry.id === 'snow-queen_05');
const attack = ifritCards.find(entry => entry.id === 'ifrit_01');

/** Линия 1—2—3—4: королева на 2, Ифрит на 3 — он и объявляет бой. */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3], terrain: 'ice' },
  ],
};

const zone = cards => ({ visibility: [], cards });

const unit = (id, cell, hp, extra = {}) => ({
  ...fighter({
    id,
    name: id,
    type: 'hero',
    currentPosition: cell,
    currentHp: hp,
    move: 2,
    attackRange: 1,
  }),
  startHp: hp,
  ...extra,
});

const slot = (id, name, order, fighters, { hand = [], deck = [], discard = [] } = {}) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone(deck),
  hand: zone(hand),
  discard: zone(discard),
  fighters,
});

/**
 * Ифрит бьёт «Чистым пламенем» (6), королева защищается «Стужей в сердце» (3). В руке Ифрита,
 * кроме карты атаки, лежат `extra` — одну из них карта сбрасывает и прибавляет её усиление
 * к защите.
 */
const buildState = ({ extra = [], seed = 1 } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    settings: { seed },
    players: [
      slot(
        '0',
        'Снежная королева',
        1,
        [unit('snow-queen', 2, 16, { attackRange: 3 })],
        {
          hand: [{ ...card05, instanceId: 'sq05_1' }, card({ id: 'sq_spare', bonus: 1 })],
          deck: [card({ id: 'sq_deck', bonus: 1 })],
        },
      ),
      slot('1', 'Ифрит', 2, [unit('ifrit', 3, 14)], {
        hand: [{ ...attack, instanceId: 'ifrit_01_1' }, ...extra],
        deck: [card({ id: 'ifrit_deck', bonus: 1 })],
      }),
    ],
    turn: { index: 1, playerId: '1', actedRound: ['1'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

const battle = (state = buildState()) => {
  const opened = runAction(state, { type: 'PICK', kind: 'card', id: 'ifrit_01_1', playerId: '1' });
  return runAction(opened, { type: 'PICK', kind: 'card', id: 'sq05_1', playerId: '0' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

/** Карта, сброшенная свойством: в сбросе Ифрита ещё лежит сыгранная карта атаки. */
const droppedOf = state => discard(player(state, '1')).find(entry => entry.id !== 'ifrit_01');

const extra = (id, bonus) => card({ id, type: 'effect', bonus, fighter: 'ifrit' });

describe('карта snow-queen_05 «Стужа в сердце»', () => {
  it('сбрасывает случайную карту противника и прибавляет её усиление к защите', () => {
    const after = battle(buildState({ extra: [extra('foe_extra', 3)] }));

    // в руке Ифрита после объявления атаки осталась одна карта — её и сбрасывает свойство
    expect(droppedOf(after)).toMatchObject({ id: 'foe_extra', bonus: 3 });
    expect(hand(player(after, '1'))).toHaveLength(0);
    // защита 3 + усиление 3 = 6 против атаки 6: урона нет
    expect(after.lastCombat).toMatchObject({
      attackValue: 6,
      defenseValue: 6,
      combatDamage: 0,
      winner: 'defender',
    });
    expect(fighterOf(after, '0', 'snow-queen').currentHp).toBe(16);
    // своя рука не тронута: королева сбросила только сыгранную карту защиты
    expect(hand(player(after, '0')).map(entry => entry.id)).toEqual(['sq_spare']);
    expect(discard(player(after, '0')).map(entry => entry.id)).toEqual(['snow-queen_05']);
  });

  it('пустая рука оппонента: сбрасывать нечего, защита остаётся 3', () => {
    const after = battle(buildState());

    expect(discard(player(after, '1')).map(entry => entry.id)).toEqual(['ifrit_01']);
    expect(after.lastCombat).toMatchObject({
      defenseValue: 3,
      combatDamage: 3,
      winner: 'attacker',
    });
    expect(fighterOf(after, '0', 'snow-queen').currentHp).toBe(13);
  });

  it('какая бы карта ни выпала, прибавляется именно её усиление', () => {
    const dropped = [];

    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const after = battle(
        buildState({
          seed,
          extra: [extra('foe_a', 1), extra('foe_b', 2), extra('foe_c', 4)],
        }),
      );
      const droppedCard = droppedOf(after);

      expect(after.lastCombat.defenseValue).toBe(3 + droppedCard.bonus);
      // рука уменьшилась ровно на сброшенную карту
      expect(hand(player(after, '1')).map(entry => entry.id)).toEqual(
        ['foe_a', 'foe_b', 'foe_c'].filter(id => id !== droppedCard.id),
      );
      dropped.push(droppedCard.id);
    }

    // сброс случайный: за шесть партий выпадали разные карты
    expect(new Set(dropped).size).toBeGreaterThan(1);
  });
});
