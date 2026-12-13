/**
 * «Искажение истины» (snow-queen_10): гибрид 4; мгновенно при 3+ осколках отменяет свойства
 * карты оппонента. Тест проверяет отмену (числа и урон карты противника не работают), нехватку
 * осколков, осколки в чужом сбросе и случай «отменять нечего» у карты без свойств.
 */
import { describe, expect, it } from 'vitest';
import { runAction } from '#shared/publicApi.js';
import ifritCards from '../../../server/content/heroes/ifrit/cards.js';
import snowQueenCards from '../../../server/content/heroes/snow-queen/cards.js';
import { card, createState, discard, fighter, PHASES, player } from '../../fixtures/state.js';

const card10 = snowQueenCards.find(entry => entry.id === 'snow-queen_10');
const lavaDefense = ifritCards.find(entry => entry.id === 'ifrit_14');

/** Линия 1—2—3—4: королева на льду, Ифрит — на лаве (его защита от лавы зависит). */
const lavaMap = {
  id: 'lava-line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'lava' },
    { id: 3, neighbors: [2, 4], terrain: 'lava' },
    { id: 4, neighbors: [3], terrain: 'lava' },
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

const shard = index => card({ id: `shard_${index}`, type: 'hybrid', bonus: 2, tags: ['shard'] });

/** Защита без свойств: отменять у неё нечего. */
const plainDefense = {
  id: 'plain_defense',
  instanceId: 'plain_defense_1',
  title: 'Простая защита',
  type: 'defense',
  value: 3,
  bonus: 1,
  fighter: 'any',
};

/**
 * Королева бьёт «Искажением истины» (4). Ифрит защищается «Мстительным джинном» (2; на лаве — 4,
 * после боя 1 урон атакующему) — свойство видно, если его не отменили.
 */
const buildState = ({ shards = 3, shardsOwner = '0', defense = null } = {}) => {
  const state = createState({
    phase: PHASES.turn,
    map: lavaMap,
    players: [
      slot(
        '0',
        'Снежная королева',
        1,
        [unit('snow-queen', 1, 16, { attackRange: 3 })],
        {
          hand: [{ ...card10, instanceId: 'sq10_1' }],
          deck: [card({ id: 'sq_deck', bonus: 1 })],
        },
      ),
      slot('1', 'Ифрит', 2, [unit('ifrit', 2, 20)], {
        hand: [defense ?? { ...lavaDefense, instanceId: 'lava_def_1' }],
        deck: [card({ id: 'foe_deck', bonus: 1 })],
      }),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

  player(state, shardsOwner).discard = zone(
    Array.from({ length: shards }, (_, index) => shard(index)),
  );
  return state;
};

/** Королева атакует, Ифрит защищается картой из руки. */
const battle = state => {
  const opened = runAction(state, { type: 'PICK', kind: 'card', id: 'sq10_1', playerId: '0' });
  const defenseId = state.players[1].hand.cards[0].instanceId;
  return runAction(opened, { type: 'PICK', kind: 'card', id: defenseId, playerId: '1' });
};

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

const defenderStatuses = state =>
  (state.lastCombat.effects ?? [])
    .filter(entry => entry.side === 'defender')
    .map(entry => entry.status);

describe('карта snow-queen_10 «Искажение истины»', () => {
  it('описана правилами: отмена в окне «мгновенно», только ещё не сработавшее', () => {
    expect(card10).toMatchObject({
      id: 'snow-queen_10',
      type: 'hybrid',
      value: 4,
      bonus: 1,
      quantity: 2,
      fighter: 'snow-queen',
    });
    expect(card10.rules).toHaveLength(1);
    expect(card10.rules[0].moment).toBe('immediately');
    // текст честно говорит про предел отмены: уже сработавшее ею не возвращается
    expect(card10.text).toContain('которые ещё не сработали');
  });

  it('при трёх осколках свойства карты противника отменяются целиком', () => {
    const after = battle(buildState({ shards: 3 }));

    // лава не подняла защиту, урон после боя не прошёл
    expect(after.lastCombat).toMatchObject({
      attackValue: 4,
      defenseValue: 2,
      combatDamage: 2,
      winner: 'attacker',
    });
    expect(fighterOf(after, '1', 'ifrit').currentHp).toBe(18);
    expect(fighterOf(after, '0', 'snow-queen').currentHp).toBe(16);
    expect(defenderStatuses(after)).toEqual(['cancelled', 'cancelled']);
  });

  it('двух осколков не хватает: лава поднимает защиту, а свойство бьёт королеву', () => {
    const after = battle(buildState({ shards: 2 }));

    expect(after.lastCombat).toMatchObject({
      attackValue: 4,
      defenseValue: 4,
      combatDamage: 0,
      winner: 'defender',
    });
    expect(fighterOf(after, '1', 'ifrit').currentHp).toBe(20);
    // «после битвы» джинна: 1 урон бойцу из этой битвы
    expect(fighterOf(after, '0', 'snow-queen').currentHp).toBe(15);
    expect(defenderStatuses(after)).toEqual(['applied', 'applied']);
  });

  it('осколки в сбросе противника не считаются: правило читает сброс владельца карты', () => {
    const after = battle(buildState({ shards: 3, shardsOwner: '1' }));

    expect(after.lastCombat.defenseValue).toBe(4);
    expect(defenderStatuses(after)).toEqual(['applied', 'applied']);
  });

  it('у карты противника нет свойств — отменять нечего', () => {
    const after = battle(buildState({ shards: 3, defense: plainDefense }));

    expect(after.lastCombat).toMatchObject({ attackValue: 4, defenseValue: 3, combatDamage: 1 });
    expect(after.lastCombat.effects.map(entry => entry.status)).not.toContain('cancelled');
    expect(fighterOf(after, '1', 'ifrit').currentHp).toBe(19);
    // сыгранная карта ушла в сброс (там же лежат осколки)
    expect(discard(player(after, '0')).map(entry => entry.id)).toContain('snow-queen_10');
  });

  it('мгновенное свойство защитника, сработавшее до отмены, не возвращается', () => {
    // защитник играет первым (очередь окон боя), поэтому его «мгновенно» успевает сработать
    // до карты атакующего: отмена гасит только ещё не разыгранные свойства — это и есть предел,
    // записанный в тексте карты
    const early = {
      id: 'early_defense',
      instanceId: 'early_defense_1',
      title: 'Ранняя защита',
      type: 'defense',
      value: 2,
      bonus: 1,
      fighter: 'any',
      rules: [
        {
          moment: 'immediately',
          then: [{ action: 'SET_HEALTH', fighterIds: ['snow-queen'], delta: -1 }],
        },
      ],
    };

    const after = battle(buildState({ shards: 3, defense: early }));

    expect(fighterOf(after, '0', 'snow-queen').currentHp).toBe(15);
    expect(defenderStatuses(after)).toContain('applied');
  });
});
