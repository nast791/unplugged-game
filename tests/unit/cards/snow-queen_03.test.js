/**
 * «Клёв в темноте» (snow-queen_03): атака 3 за ворону; на победе королева смотрит руку игрока
 * из битвы и выбивает выбранную карту. Тест проверяет окно выбора на чужой руке, сброс именно
 * выбранной карты в сброс противника, пустую руку и игру на троих (карта берётся у того, с кем
 * был бой, а не у первого врага).
 */
import { describe, expect, it } from 'vitest';
import { runAction } from '#shared/publicApi.js';
import snowQueenCards from '../../../server/content/heroes/snow-queen/cards.js';
import { createState, discard, fighter, hand, PHASES, player } from '../../fixtures/state.js';

const card03 = snowQueenCards.find(entry => entry.id === 'snow-queen_03');

/** Линия 1—2—3—4: ворона на 1, противник на 2 — ворона достаёт его своей атакой. */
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

const crow = cell =>
  unit('crow_1', cell, 2, {
    name: 'Кристальная ворона',
    type: 'assistant',
    group: 'crow',
    move: 3,
    attackRange: 1,
  });

/** Королева стоит в стороне: в бою участвует ворона, но герой держит партию живой. */
const queen = cell => unit('snow-queen', cell, 16, { name: 'Снежная королева', attackRange: 3 });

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

/** Ворона бьёт «Клёвом в темноте», у защитника в руке две карты — их он и показывает. */
const buildState = ({ foeHand } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot('0', 'Снежная королева', 1, [crow(1), queen(4)], {
        hand: [{ ...card03, instanceId: 'sq03_1' }],
        deck: [foeCard('sq_deck', 'Колода', 1)],
      }),
      slot('1', 'Ифрит', 2, [unit('ifrit', 2, 20)], {
        hand:
          foeHand ??
          [foeCard('foe_a', 'Ледяной панцирь', 1), foeCard('foe_b', 'Укус', 2)],
        deck: [foeCard('foe_deck', 'Колода', 1)],
      }),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

/** Ворона атакует, защитник пасует: на победе вороны открывается окно чужой руки. */
const battle = (state = buildState(), defenderId = '1') => {
  const opened = runAction(state, { type: 'PICK', kind: 'card', id: 'sq03_1', playerId: '0' });
  return runAction(opened, { type: 'UI_OK', playerId: defenderId });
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

/** Третий игрок: враг обеим сторонам, но в бою участвует только он с вороной. */
const buildThreePlayers = () =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot('0', 'Снежная королева', 1, [crow(1), queen(4)], {
        hand: [{ ...card03, instanceId: 'sq03_1' }],
      }),
      slot('1', 'Ифрит', 2, [unit('ifrit', 3, 20)], {
        hand: [foeCard('other_a', 'Своя', 1)],
      }),
      slot('2', 'Гамма', 3, [unit('gamma', 2, 20)], {
        hand: [foeCard('foe_a', 'Ледяной панцирь', 1)],
      }),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

describe('карта snow-queen_03 «Клёв в темноте»', () => {
  it('на победе открывает руку игрока из битвы и показывает её карты', () => {
    const waiting = battle();

    expect(waiting.lastCombat).toMatchObject({
      attackValue: 3,
      defenseValue: 0,
      winner: 'attacker',
    });
    expect(waiting.combat).toMatchObject({ stage: 'close' });
    expect(waiting.targeting).toMatchObject({ kind: 'options', required: true, playerId: '0' });
    expect(waiting.targeting.candidates.map(entry => entry.title)).toEqual([
      'Ледяной панцирь',
      'Укус',
    ]);
  });

  it('выбранную королевой карту противник сбрасывает: она уходит из его руки в его сброс', () => {
    const next = choose(battle(), 'Укус');

    expect(next.combat).toBeNull();
    expect(discard(player(next, '1')).map(entry => entry.id)).toEqual(['foe_b']);
    expect(hand(player(next, '1')).map(entry => entry.id)).toEqual(['foe_a']);
    // своя рука не тронута: карта ушла в сброс противника, у королевы — только сыгранная карта боя
    expect(hand(player(next, '0'))).toHaveLength(0);
    expect(discard(player(next, '0')).map(entry => entry.id)).toEqual(['snow-queen_03']);
  });

  it('пустая рука противника: выбирать нечего, окно не открывается и бой закрывается сам', () => {
    const waiting = battle(buildState({ foeHand: [] }));

    expect(waiting.targeting ?? null).toBeNull();
    expect(waiting.combat ?? null).toBeNull();
    expect(waiting.lastCombat.winner).toBe('attacker');
    expect(discard(player(waiting, '1'))).toHaveLength(0);
  });

  it('в игре на троих выбивает карту у того, с кем была битва, а не у первого врага партии', () => {
    const waiting = battle(buildThreePlayers(), '2');

    expect(waiting.targeting.playerId).toBe('0');
    expect(waiting.targeting.candidates.map(entry => entry.title)).toEqual(['Ледяной панцирь']);

    const next = choose(waiting, 'Ледяной панцирь');

    expect(discard(player(next, '2')).map(entry => entry.id)).toEqual(['foe_a']);
    expect(discard(player(next, '1'))).toHaveLength(0);
    expect(hand(player(next, '1')).map(entry => entry.id)).toEqual(['other_a']);
  });
});
