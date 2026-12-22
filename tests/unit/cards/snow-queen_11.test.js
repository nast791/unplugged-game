/**
 * «Метель из осколков» (snow-queen_11): эффект; королева идёт до 4 клеток сквозь бойцов
 * противника, и каждый проход через бойца наносит ему 1 урон. Тест проверяет параметры перемещения,
 * урон за каждый проход, исчерпание четырёх шагов и замороженную королеву.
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

const card11 = snowQueenCards.find(entry => entry.id === 'snow-queen_11');

/** Линия 1—2—3—4—5—6: королева на 1, враги на пути — и есть куда пройти дальше. */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3, 5], terrain: 'ice' },
    { id: 5, neighbors: [4, 6], terrain: 'ice' },
    { id: 6, neighbors: [5], terrain: 'ice' },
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
 * Королева держит «Метель из осколков». `foes` — бойцы противника на маршруте,
 * `frozen` — статус на самой королеве.
 */
const buildState = ({ foes = [{ id: 'ifrit', cell: 2, hp: 5 }], frozen = false } = {}) =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Снежная королева',
        1,
        [unit('snow-queen', 1, 16, { attackRange: 3, frozen })],
        {
          hand: [{ ...card11, instanceId: 'sq11_1' }],
          deck: [card({ id: 'sq_deck', bonus: 1 })],
        },
      ),
      slot('1', 'Ифрит', 2, foes.map(foe => unit(foe.id, foe.cell, foe.hp))),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });

const play = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'sq11_1', playerId: '0' });

const step = (state, cellId) =>
  runAction(state, {
    type: 'PICK',
    kind: 'cell',
    id: String(cellId),
    fighterId: 'snow-queen',
    playerId: '0',
  });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта snow-queen_11 «Метель из осколков»', () => {
  it('открывает перемещение на 4 клетки сквозь врагов с уроном 1 за каждого пройденного', () => {
    const played = play(buildState());

    expect(played.movement).toMatchObject({
      playerId: '0',
      budget: 4,
      throughEnemies: true,
      damageOnPass: 1,
      fighters: ['snow-queen'],
    });
    expect(hand(player(played, '0'))).toHaveLength(0);
    expect(discard(player(played, '0')).map(entry => entry.id)).toEqual(['snow-queen_11']);
  });

  it('каждый проход через бойца наносит урон: повторный проход бьёт снова', () => {
    const state = buildState({
      foes: [
        { id: 'ifrit', cell: 2, hp: 5 },
        { id: 'gamma', cell: 3, hp: 5 },
      ],
    });

    const first = step(play(state), 2);
    expect(String(fighterOf(first, '0', 'snow-queen').currentPosition)).toBe('2');
    expect(fighterOf(first, '1', 'ifrit').currentHp).toBe(4);

    // уход с клетки Ифрита — не проход через него: второй урон ему не идёт
    const second = step(first, 3);
    expect(String(fighterOf(second, '0', 'snow-queen').currentPosition)).toBe('3');
    expect(fighterOf(second, '1', 'ifrit').currentHp).toBe(4);
    expect(fighterOf(second, '1', 'gamma').currentHp).toBe(4);

    // снова входим на клетку Ифрита — второй проход, ещё 1 урон
    const third = step(second, 2);
    expect(fighterOf(third, '1', 'ifrit').currentHp).toBe(3);
    expect(fighterOf(third, '1', 'gamma').currentHp).toBe(4);
  });

  it('четыре шага исчерпывают эффект: перемещение и слот карты закрываются сами', () => {
    let state = play(buildState());

    for (const cellId of [2, 3, 4, 5]) state = step(state, cellId);

    expect(String(fighterOf(state, '0', 'snow-queen').currentPosition)).toBe('5');
    expect(state.movement ?? null).toBeNull();
    expect(state.effect ?? null).toBeNull();
    expect(ap(state)).toBe(1);
  });

  it('замороженная королева карту не разыгрывает: шага нет, карта остаётся топливом', () => {
    const state = buildState({ frozen: true });

    expect(runUi(state, '0').playableCardIds ?? []).not.toContain('sq11_1');
    expect(runUi(state, '0').disabledCardIds ?? []).toContain('sq11_1');

    const played = play(state);

    expect(played.movement ?? null).toBeNull();
    expect(discard(player(played, '0')).map(entry => entry.id)).toEqual(['snow-queen_11']);
    expect(ap(played)).toBe(1);
  });
});
