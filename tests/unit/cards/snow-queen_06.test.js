/**
 * «Ледяное копьё» (snow-queen_06): гибрид 3; на льду значение 5, при 6+ осколках — 7 на любой
 * клетке, а сама карта с меткой `shard` пополняет сброс. Тест ведёт атаку во всех сочетаниях
 * льда и порога осколков и проверяет число боя и счёт осколков.
 */
import { describe, expect, it } from 'vitest';
import { shardCount } from '#shared/helpers/shards.js';
import { runAction } from '#shared/publicApi.js';
import snowQueenCards from '../../../server/content/heroes/snow-queen/cards.js';
import { card, createState, discard, fighter, PHASES, player } from '../../fixtures/state.js';

const card06 = snowQueenCards.find(entry => entry.id === 'snow-queen_06');

/** Линия 1—2—3—4: королева на 1, противник на 2. Землю под королевой задаём вариантом карты. */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3], terrain: 'ice' },
  ],
};

const mapWith = terrain => ({
  ...lineMap,
  nodes: lineMap.nodes.map(node => (node.id === 1 ? { ...node, terrain } : node)),
});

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

/** Осколок — карта с меткой `shard`; счётчик осколков читается по сбросу королевы. */
const shard = index => card({ id: `shard_${index}`, type: 'hybrid', bonus: 2, tags: ['shard'] });

/** Королева бьёт «Ледяным копьём»; осколки лежат в её сбросе. */
const buildState = ({ shards = 0, terrain = 'ice' } = {}) => {
  const state = createState({
    phase: PHASES.turn,
    map: mapWith(terrain),
    players: [
      slot(
        '0',
        'Снежная королева',
        1,
        [unit('snow-queen', 1, 16, { attackRange: 3 })],
        {
          hand: [{ ...card06, instanceId: 'sq06_1' }],
          deck: [card({ id: 'sq_deck', bonus: 1 })],
        },
      ),
      slot('1', 'Ифрит', 2, [unit('ifrit', 2, 20)]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

  player(state, '0').discard = zone(
    Array.from({ length: shards }, (_, index) => shard(index)),
  );
  return state;
};

/** Атака «Ледяным копьём», защитник пасует. */
const battle = (state = buildState()) => {
  const opened = runAction(state, { type: 'PICK', kind: 'card', id: 'sq06_1', playerId: '0' });
  return runAction(opened, { type: 'UI_OK', playerId: '1' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта snow-queen_06 «Ледяное копьё»', () => {
  it('на клетке льда значение становится 5, а сыгранная карта добавляет осколок', () => {
    const after = battle(buildState({ terrain: 'ice' }));

    expect(after.lastCombat).toMatchObject({ attackValue: 5, defenseValue: 0, combatDamage: 5 });
    expect(fighterOf(after, '1', 'ifrit').currentHp).toBe(15);
    // карта с меткой `shard` ушла в сброс — осколков стало на один больше
    expect(discard(player(after, '0')).map(entry => entry.id)).toEqual(['snow-queen_06']);
    expect(shardCount(after, '0')).toBe(1);
  });

  it('без льда карта остаётся тройкой', () => {
    const after = battle(buildState({ terrain: 'forest' }));

    expect(after.lastCombat).toMatchObject({ attackValue: 3, combatDamage: 3 });
    expect(fighterOf(after, '1', 'ifrit').currentHp).toBe(17);
  });

  it('шесть осколков дают 7 на любой клетке', () => {
    const after = battle(buildState({ shards: 6, terrain: 'forest' }));

    expect(after.lastCombat).toMatchObject({ attackValue: 7, combatDamage: 7 });
    expect(fighterOf(after, '1', 'ifrit').currentHp).toBe(13);
    expect(shardCount(after, '0')).toBe(7);
  });

  it('пять осколков — ещё не порог; шесть перебивают лёд', () => {
    expect(battle(buildState({ shards: 5, terrain: 'ice' })).lastCombat.attackValue).toBe(5);

    const next = battle(buildState({ shards: 6, terrain: 'ice' }));

    // сработали оба правила, но последнее выставило значение целиком
    expect(next.lastCombat.attackValue).toBe(7);
  });
});
