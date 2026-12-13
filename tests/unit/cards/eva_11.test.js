/**
 * Карта eva_11 «Тыгыдык в три ночи» — эффект (bonus 1).
 * Переместите Еву на расстояние до 4 клеток сквозь бойцов противника и наложите Ослепление на всех, через
 * кого она прошла, до конца следующего хода Евы.
 * Проверяем: бюджет 4, пошаговый шаг, Ослепление только пройденным и закрытие эффекта на исходе шагов.
 */
import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction, runUi } from '#shared/publicApi.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import { createState, discard, fighter, PHASES, player } from '../../fixtures/state.js';

const card = evaCards.find(entry => entry.id === 'eva_11');

/** Линия 8—9—10—11—12—13—14: Бета на 9, Гамма на 11, Дельта на 13. */
const lineMap = {
  id: 'eva-line',
  name: 'Eva line',
  nodes: [
    { id: 8, terrain: 'desert' },
    { id: 9, terrain: 'desert' },
    { id: 10, terrain: 'desert' },
    { id: 11, terrain: 'desert' },
    { id: 12, terrain: 'desert' },
    { id: 13, terrain: 'desert' },
    { id: 14, terrain: 'desert' },
  ].map((node, index, list) => ({
    ...node,
    x: index,
    y: 0,
    neighbors: [list[index - 1]?.id, list[index + 1]?.id].filter(id => id != null),
  })),
};

const zone = cards => ({ visibility: [], cards });

const unit = (id, cell, hp, extra = {}) => ({
  ...fighter({
    id,
    name: id,
    type: 'hero',
    currentPosition: cell,
    currentHp: hp,
    move: 3,
    attackRange: 1,
  }),
  startHp: hp,
  ...extra,
});

const slot = (id, name, order, fighters, hand = []) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone([]),
  hand: zone(hand),
  discard: zone([]),
  fighters,
});

/** Ева на 8 держит «Тыгыдык в три ночи»; враги стоят на её пути: 9, 11 и 13. */
const buildState = () =>
  createState({
    phase: PHASES.turn,
    map: lineMap,
    players: [
      slot(
        '0',
        'Ева',
        1,
        [unit('eva', 8, 9, { name: 'Ева' })],
        [{ ...card, instanceId: 'eva_11_1' }],
      ),
      slot('1', 'Бета', 2, [
        unit('beta', 9, 13),
        unit('gamma', 11, 4, { type: 'assistant' }),
        unit('delta', 13, 4, { type: 'assistant' }),
      ]),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

const play = state =>
  runAction(state, { type: 'PICK', kind: 'card', id: 'eva_11_1', playerId: '0' });

const step = (state, cellId) =>
  runAction(state, { type: 'PICK', kind: 'cell', id: cellId, fighterId: 'eva', playerId: '0' });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

describe('карта eva_11 «Тыгыдык в три ночи»', () => {
  it('описана перемещением сквозь врагов с Ослеплением на проходе', () => {
    expect(card.rules.map(rule => rule.moment)).toEqual(['effect']);
    expect(isMoment(card.rules[0].moment)).toBe(true);
    expect(card).toMatchObject({
      type: 'effect',
      value: null,
      bonus: 1,
      quantity: 2,
      fighter: 'eva',
    });
    expect(card.rules[0].then[0]).toMatchObject({
      action: 'SET_MOVEMENT',
      op: 'open',
      fighters: ['eva'],
      budget: 4,
      throughEnemies: true,
      statusOnPass: { status: 'blinded', until: 'sourceTurnEnd' },
    });
  });

  it('открывает пошаговое перемещение на 4 шага и ждёт клика по клетке', () => {
    const played = play(buildState());

    expect(played.movement).toMatchObject({
      playerId: '0',
      budget: 4,
      fighters: ['eva'],
      throughEnemies: true,
      stepwise: true,
      statusOnPass: { status: 'blinded', until: 'sourceTurnEnd' },
    });
    // действие уже объявлено, но единица ещё не списана: перемещение идёт
    expect(played.turn.actionsLeft).toBe(2);

    const ui = runUi(played, '0', { selectedFighterId: 'eva' });
    expect(ui.phase).toBe('movement');
    // с 8 видна только соседняя 9 — клетка Беты: шаг сквозь неё разрешён
    expect(ui.highlightedCellIds).toEqual(['9']);
  });

  it('шаг сквозь бойца противника слепит его до конца следующего хода Евы', () => {
    const stepped = step(play(buildState()), 9);

    expect(fighterOf(stepped, '0', 'eva').currentPosition).toBe(9);
    expect(fighterOf(stepped, '1', 'beta').statuses.blinded).toMatchObject({
      until: 'sourceTurnEnd',
      by: '0',
      atTurn: 1,
    });
    // маршрут шага записан: по нему и видно, кого прошли
    expect(stepped.movement.moves[0]).toMatchObject({
      fighterId: 'eva',
      from: 8,
      to: 9,
      route: ['8', '9'],
    });
    // Гамма стоит дальше по линии — её ещё не проходили
    expect(fighterOf(stepped, '1', 'gamma').statuses).toBeUndefined();
    // на клетке врага можно только transit: закрыть эффект здесь нельзя
    expect(() => runAction(stepped, { type: 'UI_OK', playerId: '0' })).toThrow(
      /нельзя закончить перемещение/,
    );
  });

  it('слепит только тех, через кого прошла; четвёртый шаг закрывает эффект', () => {
    let run = play(buildState());
    run = step(run, 9); // сквозь Бету
    run = step(run, 10);
    run = step(run, 11); // сквозь Гамму

    expect(fighterOf(run, '1', 'gamma').statuses.blinded).toMatchObject({
      until: 'sourceTurnEnd',
      by: '0',
      atTurn: 1,
    });
    // Дельту на 13 не проходили
    expect(fighterOf(run, '1', 'delta').statuses).toBeUndefined();
    expect(fighterOf(run, '0', 'eva').currentPosition).toBe(11);

    // четвёртый шаг: бюджет 4 исчерпан, эффект закрывается сам
    run = step(run, 12);

    expect(fighterOf(run, '0', 'eva').currentPosition).toBe(12);
    expect(run.movement).toBeNull();
    expect(run.effect).toBeNull();
    // шаги кончились и подсвеченных клеток нет — действие списано
    expect(run.turn.actionsLeft).toBe(1);
    expect(discard(player(run, '0')).map(entry => entry.id)).toEqual(['eva_11']);
  });

  it('шаг ровно на одну клетку: за один клик через две клетки не пройти', () => {
    const played = play(buildState());

    expect(() => step(played, 10)).toThrow(/не соседняя/);
    // Ева осталась на 8, статусов ни у кого нет
    expect(fighterOf(played, '0', 'eva').currentPosition).toBe(8);
    expect(fighterOf(played, '1', 'beta').statuses).toBeUndefined();
  });
});
