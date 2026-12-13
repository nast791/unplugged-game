/**
 * «Вечность» (snow-queen_13): эффект; возвращает поверженную Кристальную ворону на любую
 * свободную клетку с 1 здоровьем, затем добирает карту. Тест проверяет окно свободных клеток
 * (не только лёд), возврат вороны и добор, отсутствие вороны в `lost` и занятые клетки.
 */
import { describe, expect, it } from 'vitest';
import { runAction, runUi } from '#shared/publicApi.js';
import snowQueenCards from '../../../server/content/heroes/snow-queen/cards.js';
import {
  ap,
  card,
  createState,
  discard,
  fighter,
  hand,
  PHASES,
  player,
} from '../../fixtures/state.js';

const card13 = snowQueenCards.find(entry => entry.id === 'snow-queen_13');

/** Линия 1—2—3—4—5: королева на 1, враг на 3, свободны 2 (лёд), 4 и 5 (лес). */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3, 5], terrain: 'forest' },
    { id: 5, neighbors: [4], terrain: 'forest' },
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

const lostCrow = () => ({
  ...fighter({
    id: 'crow_1',
    name: 'Кристальная ворона',
    type: 'assistant',
    group: 'crow',
    currentPosition: null,
    currentHp: 0,
    startHp: 2,
    move: 3,
    attackRange: 1,
  }),
});

const slot = (
  id,
  name,
  order,
  fighters,
  { hand = [], deck = [], discard = [], lost = [] } = {},
) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone(deck),
  hand: zone(hand),
  discard: zone(discard),
  lost,
  fighters,
});

/**
 * Королева держит «Вечность». `crowLost` — лежит ли ворона в `lost`,
 * `blocked` — заняты ли все свободные клетки чужими бойцами.
 */
const buildState = ({ crowLost = true, blocked = false } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot('0', 'Снежная королева', 1, [unit('snow-queen', 1, 16, { attackRange: 3 })], {
        hand: [{ ...card13, instanceId: 'sq13_1' }],
        deck: [card({ id: 'deck_a', bonus: 1 }), card({ id: 'deck_b', bonus: 1 })],
        lost: crowLost ? [lostCrow()] : [],
      }),
      slot(
        '1',
        'Ифрит',
        2,
        blocked
          ? [
              unit('ifrit', 2, 20),
              unit('gamma', 3, 20),
              unit('delta', 4, 20),
              unit('epsilon', 5, 20),
            ]
          : [unit('ifrit', 3, 20)],
      ),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

const play = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'sq13_1', playerId: '0' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта snow-queen_13 «Вечность»', () => {
  it('окно открывается на любой свободной клетке, а не только на льду', () => {
    const played = play(buildState());

    expect(played.targeting).toMatchObject({ kind: 'cells', required: true, playerId: '0' });
    expect(played.targeting.candidates.map(entry => entry.cellId)).toEqual(['2', '4', '5']);
    // слот эффекта живёт до выбора клетки
    expect(played.effect).not.toBeNull();
    expect(fighterOf(played, '0', 'crow_1')).toBeUndefined();
  });

  it('выбранная клетка поднимает ворону с 1 здоровьем и приносит карту', () => {
    const played = play(buildState());
    const revived = runAction(played, {
      type: 'PICK',
      kind: 'cell',
      id: '4',
      playerId: '0',
    });

    const crow = fighterOf(revived, '0', 'crow_1');
    expect(String(crow.currentPosition)).toBe('4');
    expect(crow.currentHp).toBe(1);
    expect(player(revived, '0').lost).toEqual([]);
    // добор с верха колоды (конец массива)
    expect(hand(player(revived, '0')).map(entry => entry.id)).toEqual(['deck_b']);
    expect(revived.targeting ?? null).toBeNull();
    expect(revived.effect ?? null).toBeNull();
    expect(ap(revived)).toBe(1);
  });

  it('поверженной вороны нет — карта не предлагается и ничего не делает', () => {
    const state = buildState({ crowLost: false });

    expect(runUi(state, '0').playableCardIds ?? []).not.toContain('sq13_1');
    expect(runUi(state, '0').disabledCardIds ?? []).toContain('sq13_1');

    const played = play(state);

    expect(played.targeting ?? null).toBeNull();
    expect(fighterOf(played, '0', 'crow_1')).toBeUndefined();
    expect(discard(player(played, '0')).map(entry => entry.id)).toEqual(['snow-queen_13']);
  });

  it('свободных клеток нет — окно не открывается, ворона остаётся убитой', () => {
    const played = play(buildState({ blocked: true }));

    expect(played.targeting ?? null).toBeNull();
    expect(player(played, '0').lost.map(entry => entry.id)).toEqual(['crow_1']);
    expect(fighterOf(played, '0', 'crow_1')).toBeUndefined();
    expect(hand(player(played, '0'))).toHaveLength(0);
  });
});
