/**
 * «Оцепенение» (snow-queen_02): защита 3; при 4+ осколках в сбросе королевы атакующий заморожен.
 * Тест ведёт настоящий бой (Ифрит бьёт, королева защищается этой картой) и проверяет порог 4,
 * что осколки считаются только в сбросе владельца карты, что заморозка закрывает шаг и живёт
 * до конца следующего хода атакующего.
 */
import { describe, expect, it } from 'vitest';
import { hasStatus, statusEntry } from '#shared/constants/statuses.js';
import { runAction, runLifecycle } from '#shared/publicApi.js';
import ifritCards from '../../../server/content/heroes/ifrit/cards.js';
import snowQueenCards from '../../../server/content/heroes/snow-queen/cards.js';
import { ap, card, createState, fighter, PHASES, player } from '../../fixtures/state.js';

const card02 = snowQueenCards.find(entry => entry.id === 'snow-queen_02');
const attack = ifritCards.find(entry => entry.id === 'ifrit_01');

/**
 * Линия 1—2—3—4: королева на 2, Ифрит на 3. После боя Ифриту есть куда шагнуть —
 * видно, закрыт ли шаг.
 */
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

/** Осколок — карта с меткой `shard`: сброс королевы и есть счётчик осколков. */
const shard = index => card({ id: `shard_${index}`, type: 'hybrid', bonus: 2, tags: ['shard'] });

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
 * Ифрит бьёт «Чистым пламенем» (6), королева защищается «Оцепенением» (3). Осколки — в сбросе
 * `shardsOwner`: по умолчанию у самой королевы, как и читает правило карты.
 */
const buildState = ({ shards = 4, shardsOwner = '0' } = {}) => {
  const state = createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Снежная королева',
        1,
        [unit('snow-queen', 2, 16, { attackRange: 3 })],
        {
          hand: [{ ...card02, instanceId: 'sq02_1' }],
          deck: [card({ id: 'sq_deck', bonus: 1 })],
        },
      ),
      slot('1', 'Ифрит', 2, [unit('ifrit', 3, 14)], {
        hand: [
          { ...attack, instanceId: 'ifrit_01_1' },
          // усиление в руке: с ним окно перемещения откроется даже замороженному бойцу
          card({ id: 'boost', type: 'effect', bonus: 2, fighter: 'ifrit' }),
        ],
        deck: [card({ id: 'ifrit_deck', bonus: 1 }), card({ id: 'ifrit_deck_2', bonus: 1 })],
      }),
    ],
    turn: { index: 1, playerId: '1', actedRound: ['1'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

  player(state, shardsOwner).discard = zone(
    Array.from({ length: shards }, (_, index) => shard(index)),
  );
  return state;
};

/** Ифрит атакует, королева защищается «Оцепенением»; бой идёт до закрытия. */
const battle = (state = buildState()) => {
  const opened = runAction(state, { type: 'PICK', kind: 'card', id: 'ifrit_01_1', playerId: '1' });
  return runAction(opened, { type: 'PICK', kind: 'card', id: 'sq02_1', playerId: '0' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

const endTurn = (state, playerId = null) => {
  if (playerId != null) state.turn = { ...state.turn, playerId };
  state.hook = PHASES.turnEnd;
  return runLifecycle(state);
};

describe('карта snow-queen_02 «Оцепенение»', () => {
  it('четыре осколка в сбросе королевы замораживают атакующего до конца его следующего хода', () => {
    const after = battle();

    const ifrit = fighterOf(after, '1', 'ifrit');
    expect(hasStatus(ifrit, 'frozen')).toBe(true);
    expect(statusEntry(ifrit, 'frozen')).toMatchObject({
      until: 'ownerNextTurnEnd',
      atTurn: 1,
    });
    // заморозка не меняет числа боя: защита 3 против атаки 6
    expect(after.lastCombat).toMatchObject({
      attackValue: 6,
      defenseValue: 3,
      combatDamage: 3,
      winner: 'attacker',
    });
    expect(fighterOf(after, '0', 'snow-queen').currentHp).toBe(13);
  });

  it('замороженный атакующий не может шагнуть: окно перемещения есть, шаг отклонён', () => {
    const after = battle();
    const closed = runAction(after, { type: 'UI_CLOSE_BATTLE', playerId: '1' });

    expect(ap(closed)).toBe(1);

    // усиление в руке открывает окно обычного перемещения даже без доступных клеток
    const moving = runAction(closed, { type: 'PICK', kind: 'deck', playerId: '1' });
    expect(moving.movement).not.toBeNull();
    expect(() =>
      runAction(moving, {
        type: 'PICK',
        kind: 'cell',
        id: '4',
        fighterId: 'ifrit',
        playerId: '1',
      }),
    ).toThrow(/заморожен/);
  });

  it('трёх осколков мало: статуса нет, атакующий ходит как обычно', () => {
    const after = battle(buildState({ shards: 3 }));

    expect(hasStatus(fighterOf(after, '1', 'ifrit'), 'frozen')).toBe(false);

    const closed = runAction(after, { type: 'UI_CLOSE_BATTLE', playerId: '1' });
    const moving = runAction(closed, { type: 'PICK', kind: 'deck', playerId: '1' });
    const moved = runAction(moving, {
      type: 'PICK',
      kind: 'cell',
      id: '4',
      fighterId: 'ifrit',
      playerId: '1',
    });

    expect(String(fighterOf(moved, '1', 'ifrit').currentPosition)).toBe('4');
  });

  it('осколки в сбросе противника не считаются: правило читает сброс владельца карты', () => {
    const after = battle(buildState({ shards: 4, shardsOwner: '1' }));

    expect(hasStatus(fighterOf(after, '1', 'ifrit'), 'frozen')).toBe(false);
  });

  it('статус переживает ход атакующего и снимается на конце его следующего хода', () => {
    const after = runAction(battle(), { type: 'UI_CLOSE_BATTLE', playerId: '1' });
    expect(hasStatus(fighterOf(after, '1', 'ifrit'), 'frozen')).toBe(true);

    const ownTurnEnded = endTurn(after, '1');
    expect(hasStatus(fighterOf(ownTurnEnded, '1', 'ifrit'), 'frozen')).toBe(true);

    const queenTurnEnded = endTurn(ownTurnEnded, '0');
    expect(hasStatus(fighterOf(queenTurnEnded, '1', 'ifrit'), 'frozen')).toBe(true);

    const nextOwnTurnEnded = endTurn(queenTurnEnded, '1');
    expect(hasStatus(fighterOf(nextOwnTurnEnded, '1', 'ifrit'), 'frozen')).toBe(false);
  });
});
