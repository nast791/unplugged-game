/**
 * «Кристальный резонанс» (snow-queen_12): эффект; при 5+ осколках наносит 2 урона каждому бойцу
 * противника в области королевы, затем замешивает карту с осколком из сброса в колоду. Тест
 * проверяет урон по области, порог 5, возврат осколка в колоду и случай, когда в области нет
 * врагов.
 */
import { describe, expect, it } from 'vitest';
import { shardCount } from '#shared/helpers/shards.js';
import { runAction, runUi } from '#shared/publicApi.js';
import snowQueenCards from '../../../server/content/heroes/snow-queen/cards.js';
import { ap, card, createState, deck, fighter, PHASES, player } from '../../fixtures/state.js';

const card12 = snowQueenCards.find(entry => entry.id === 'snow-queen_12');

/** Линия 1—2—3—4—5: королева на 1, её область — земля клетки 1. */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3, 5], terrain: 'ice' },
    { id: 5, neighbors: [4], terrain: 'ice' },
  ],
};

/** Королева на лесу: враги на льду оказываются вне её области. */
const forestQueenMap = {
  ...lineMap,
  nodes: lineMap.nodes.map(node => (node.id === 1 ? { ...node, terrain: 'forest' } : node)),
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

const crow = cell =>
  unit('crow_1', cell, 2, {
    name: 'Кристальная ворона',
    type: 'assistant',
    group: 'crow',
    move: 3,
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

const shard = index => card({ id: `shard_${index}`, type: 'hybrid', bonus: 2, tags: ['shard'] });

/**
 * Королева на 1, два врага и своя ворона — на льду в её области (в варианте с лесом королевы
 * враги оказываются вне её). Осколки лежат в сбросе королевы, колода — две карты.
 */
const buildState = ({ shards = 5, map = lineMap } = {}) => {
  const state = createState({
    phase: PHASES.turn,
    map,
    players: [
      slot(
        '0',
        'Снежная королева',
        1,
        [unit('snow-queen', 1, 16, { attackRange: 3 }), crow(4)],
        {
          hand: [{ ...card12, instanceId: 'sq12_1' }],
          deck: [card({ id: 'deck_a', bonus: 1 }), card({ id: 'deck_b', bonus: 1 })],
        },
      ),
      slot('1', 'Ифрит', 2, [unit('ifrit', 2, 20), unit('gamma', 3, 20)]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

  player(state, '0').discard = zone(
    Array.from({ length: shards }, (_, index) => shard(index)),
  );
  return state;
};

const play = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'sq12_1', playerId: '0' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

const deckIds = state => deck(player(state, '0')).map(entry => entry.id);

describe('карта snow-queen_12 «Кристальный резонанс»', () => {
  it('при пяти осколках бьёт на 2 каждого врага в области королевы и возвращает случайный осколок', () => {
    const after = play(buildState({ shards: 5 }));

    expect(fighterOf(after, '1', 'ifrit').currentHp).toBe(18);
    expect(fighterOf(after, '1', 'gamma').currentHp).toBe(18);
    // своя ворона в той же области не задета: урон только по бойцам противника
    expect(fighterOf(after, '0', 'crow_1').currentHp).toBe(2);
    // один осколок ушёл из сброса в колоду — не обязательно первый по порядку
    expect(shardCount(after, '0')).toBe(4);
    expect(deckIds(after).filter(id => id.startsWith('shard_'))).toHaveLength(1);
    expect(deckIds(after)).toHaveLength(3);
    expect(ap(after)).toBe(1);
  });

  it('четырёх осколков мало: ни урона, ни замешивания', () => {
    const after = play(buildState({ shards: 4 }));

    expect(fighterOf(after, '1', 'ifrit').currentHp).toBe(20);
    expect(fighterOf(after, '1', 'gamma').currentHp).toBe(20);
    expect(shardCount(after, '0')).toBe(4);
    expect(deckIds(after)).toEqual(['deck_a', 'deck_b']);
  });

  it('врагов в области королевы нет — карта ничего не делает и не предлагается', () => {
    // «затем» относится к той же последовательности: без урона осколок не замешивается
    const state = buildState({ shards: 5, map: forestQueenMap });
    const ui = runUi(state, '0');

    expect(ui.playableCardIds).toEqual([]);
    expect(ui.disabledCardIds).toEqual(['sq12_1']);

    expect(player(state, '0').discard.cards).toHaveLength(5);
    expect(deckIds(state)).toEqual(['deck_a', 'deck_b']);
  });
});
