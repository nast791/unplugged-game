/**
 * «Ледяное зеркало» (snow-queen_09): гибрид 3 с меткой `shard`; во время битвы королева смотрит
 * руку противника и выбивает выбранную карту. Тест проверяет окно до расчёта чисел, сброс
 * выбранной карты, пустую руку и то, что сыгранная карта становится осколком в сбросе.
 */
import { describe, expect, it } from 'vitest';
import { shardCount } from '#shared/helpers/shards.js';
import { runAction } from '#shared/publicApi.js';
import ifritCards from '../../../server/content/heroes/ifrit/cards.js';
import snowQueenCards from '../../../server/content/heroes/snow-queen/cards.js';
import { card, createState, discard, fighter, hand, PHASES, player } from '../../fixtures/state.js';

const card09 = snowQueenCards.find(entry => entry.id === 'snow-queen_09');
const attack = ifritCards.find(entry => entry.id === 'ifrit_01');

/** Линия 1—2—3—4: королева на 2, Ифрит на 3 — он объявляет бой. */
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

const foeCard = (id, title, bonus) => ({
  id,
  instanceId: id,
  title,
  type: 'defense',
  value: 2,
  bonus,
  fighter: 'any',
});

/**
 * Ифрит бьёт «Чистым пламенем» (6), королева защищается «Ледяным зеркалом» (3). В руке Ифрита,
 * кроме карты атаки, лежат две карты — их и показывает свойство.
 */
const buildState = ({ foeHand } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Снежная королева',
        1,
        [unit('snow-queen', 2, 16, { attackRange: 3 })],
        {
          hand: [{ ...card09, instanceId: 'sq09_1' }, card({ id: 'sq_spare', bonus: 1 })],
          deck: [card({ id: 'sq_deck', bonus: 1 })],
        },
      ),
      slot('1', 'Ифрит', 2, [unit('ifrit', 3, 14)], {
        hand:
          foeHand ??
          [
            { ...attack, instanceId: 'ifrit_01_1' },
            foeCard('foe_a', 'Ледяной панцирь', 1),
            foeCard('foe_b', 'Укус', 2),
          ],
        deck: [card({ id: 'foe_deck', bonus: 1 })],
      }),
    ],
    turn: { index: 1, playerId: '1', actedRound: ['1'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Ифрит атакует, королева защищается «Ледяным зеркалом»: бой останавливается на выборе карты. */
const battle = (state = buildState()) => {
  const opened = runAction(state, { type: 'PICK', kind: 'card', id: 'ifrit_01_1', playerId: '1' });
  return runAction(opened, { type: 'PICK', kind: 'card', id: 'sq09_1', playerId: '0' });
};

const choose = (state, title) => {
  const chosen = state.targeting.candidates.find(entry => entry.title === title);
  const marked = runAction(state, {
    type: 'PICK',
    kind: 'option',
    id: chosen.optionId,
    playerId: '0',
  });
  return runAction(marked, { type: 'UI_OK', playerId: '0' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта snow-queen_09 «Ледяное зеркало»', () => {
  it('во время битвы показывает руку игрока из битвы, числа боя ещё не посчитаны', () => {
    const waiting = battle();

    expect(waiting.combat).toMatchObject({ stage: 'reveal' });
    expect(waiting.lastCombat ?? null).toBeNull();
    expect(waiting.targeting).toMatchObject({ kind: 'options', required: true, playerId: '0' });
    expect(waiting.targeting.candidates.map(entry => entry.title)).toEqual([
      'Ледяной панцирь',
      'Укус',
    ]);
  });

  it('выбранную карту сбрасывает противник; своя карта после боя становится осколком', () => {
    const next = choose(battle(), 'Укус');

    expect(next.lastCombat).toMatchObject({
      attackValue: 6,
      defenseValue: 3,
      combatDamage: 3,
      winner: 'attacker',
    });
    expect(fighterOf(next, '0', 'snow-queen').currentHp).toBe(13);
    expect(discard(player(next, '1')).map(entry => entry.id)).toEqual(['foe_b', 'ifrit_01']);
    expect(hand(player(next, '1')).map(entry => entry.id)).toEqual(['foe_a']);
    // карта с меткой `shard` ушла в сброс королевы — осколков стало 1
    expect(discard(player(next, '0')).map(entry => entry.id)).toEqual(['snow-queen_09']);
    expect(shardCount(next, '0')).toBe(1);
  });

  it('пустая рука противника: выбирать нечего, бой считается как обычно', () => {
    const state = buildState({
      foeHand: [{ ...attack, instanceId: 'ifrit_01_1' }],
    });

    const after = battle(state);

    expect(after.targeting ?? null).toBeNull();
    expect(after.combat ?? null).toBeNull();
    expect(after.lastCombat).toMatchObject({ attackValue: 6, combatDamage: 3 });
    expect(discard(player(after, '1')).map(entry => entry.id)).toEqual(['ifrit_01']);
  });
});
