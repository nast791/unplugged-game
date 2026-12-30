import { describe, expect, it } from 'vitest';
import {
  hidesOpponentMovementDraft,
  movementReplayOf,
  movementStatusAddsOf,
  movementStatusSnapshotOf,
} from '../../../app/composables/game/useGameView.js';

/**
 * Прыжок для чужих: запись делает `useGameView` в момент закрытия черновика перемещения, а доска
 * играет по ней от `origins` к итоговым клеткам. Проверяем, что в запись попадает старт каждого
 * тронутого бойца и что она не появляется, пока перемещение открыто или шагов не было.
 */
describe('movementReplayOf', () => {
  it('закрытое шаговое перемещение запоминает старт каждого тронутого бойца и весь путь', () => {
    const movement = {
      playerId: 'A',
      stepwise: true,
      origins: { alpha: '8' },
      moves: [
        { fighterId: 'alpha', from: 8, to: 9 },
        { fighterId: 'alpha', from: 9, to: 10 },
        { fighterId: 'beta', from: 10, to: 11 },
      ],
    };

    expect(movementReplayOf(movement, null, 7)).toEqual({
      id: '7',
      playerId: 'A',
      origins: { alpha: '8', beta: '10' },
      paths: { alpha: ['8', '9', '10'], beta: ['10', '11'] },
    });
  });

  it('проход сквозь занятые клетки сохраняет весь маршрут, а не только конец', () => {
    const movement = {
      playerId: 'A',
      stepwise: true,
      origins: { alpha: '1' },
      moves: [
        { fighterId: 'alpha', from: 1, to: 2, route: ['2'] },
        { fighterId: 'alpha', from: 2, to: 3 },
        { fighterId: 'alpha', from: 3, to: 4, route: ['3', '4'] },
      ],
    };

    expect(movementReplayOf(movement, null, 3).paths.alpha).toEqual(['1', '2', '3', '4']);
  });

  it('два действия-перемещения подряд дают два прыжка от своих стартов', () => {
    const first = {
      playerId: 'A',
      origins: { alpha: '8' },
      moves: [{ fighterId: 'alpha', from: 8, to: 9 }],
    };
    const second = {
      playerId: 'A',
      origins: { alpha: '9' },
      moves: [{ fighterId: 'alpha', from: 9, to: 10 }],
    };

    expect(movementReplayOf(first, null, 1)).toEqual({
      id: '1',
      playerId: 'A',
      origins: { alpha: '8' },
      paths: { alpha: ['8', '9'] },
    });
    expect(movementReplayOf(second, null, 2)).toEqual({
      id: '2',
      playerId: 'A',
      origins: { alpha: '9' },
      paths: { alpha: ['9', '10'] },
    });
  });

  it('открытое перемещение и пустой черновик анимации не дают', () => {
    const movement = {
      playerId: 'A',
      origins: { alpha: '8' },
      moves: [{ fighterId: 'alpha', from: 8, to: 9 }],
    };

    expect(movementReplayOf(movement, { playerId: 'A' }, 1)).toBe(null);
    expect(
      movementReplayOf({ playerId: 'A', origins: {}, moves: [] }, null, 1),
    ).toBe(null);
    expect(movementReplayOf(null, null, 1)).toBe(null);
  });

  it('обычное перемещение чужим — один прыжок от старта к финальной клетке', () => {
    const movement = {
      playerId: 'A',
      origins: { alpha: '8' },
      moves: [
        { fighterId: 'alpha', from: 8, to: 9 },
        { fighterId: 'alpha', from: 9, to: 10 },
      ],
    };

    expect(movementReplayOf(movement, null, 5).paths).toEqual({
      alpha: ['8', '10'],
    });
  });

  it('шаговое перемещение с маршрутом показывает каждый шаг', () => {
    const movement = {
      playerId: 'A',
      stepwise: true,
      origins: { alpha: '1' },
      moves: [
        { fighterId: 'alpha', from: 1, to: 2, route: ['1', '2'] },
        { fighterId: 'alpha', from: 2, to: 3, route: ['2', '3'] },
        { fighterId: 'alpha', from: 3, to: 4 },
      ],
    };

    expect(movementReplayOf(movement, null, 6).paths).toEqual({
      alpha: ['1', '2', '3', '4'],
    });
  });

  it('между шагами чужого перемещения экран не обновляется, пока черновик открыт', () => {
    const open = { playerId: 'A', moves: [] };
    const step = { playerId: 'A', moves: [{ fighterId: 'alpha', from: 1, to: 2 }] };

    expect(
      hidesOpponentMovementDraft({
        before: open,
        after: step,
        viewerId: 'B',
      }),
    ).toBe(true);
    expect(
      hidesOpponentMovementDraft({
        before: null,
        after: open,
        viewerId: 'B',
      }),
    ).toBe(false);
    expect(
      hidesOpponentMovementDraft({
        before: open,
        after: { playerId: 'A', moves: [], bonusUsed: true },
        viewerId: 'B',
      }),
    ).toBe(true);
    expect(
      hidesOpponentMovementDraft({
        before: open,
        after: step,
        viewerId: 'A',
      }),
    ).toBe(false);
    expect(
      hidesOpponentMovementDraft({
        before: step,
        after: null,
        viewerId: 'B',
      }),
    ).toBe(false);
  });

  it('новый статус на проходе отличается от уже стоявшего у бойца', () => {
    const before = {
      players: [
        { id: 'B', fighters: [{ id: 'alpha' }] },
        { id: 'A', fighters: [{ id: 'beta', statuses: { blinded: { until: 'sourceTurnEnd' } } }] },
      ],
    };
    const after = {
      players: [
        {
          id: 'B',
          fighters: [{ id: 'alpha', statuses: { blinded: { until: 'sourceTurnEnd' } } }],
        },
        { id: 'A', fighters: [{ id: 'beta', statuses: { blinded: { until: 'sourceTurnEnd' } } }] },
      ],
    };

    expect(
      movementStatusAddsOf(movementStatusSnapshotOf(before), after, 'blinded'),
    ).toEqual([{ playerId: 'B', fighterId: 'alpha', statuses: ['blinded'] }]);
  });
});
