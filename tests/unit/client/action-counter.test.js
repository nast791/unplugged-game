import { describe, expect, it } from 'vitest';
import { createGame } from '../../../server/create.js';
import { load, view } from '../../../server/party.js';
import { runAction, runUi } from '#shared/publicApi.js';
import { numberedCellId, startAreaCellIds } from '#shared/helpers/placement.js';
import { remainingActions } from '#shared/helpers/turn.js';
import { adaptPartyView } from '../../../app/composables/game/useGameView.js';
import { player } from '../../fixtures/state.js';

/**
 * Счётчик действий на карточке героя (находка владельца, m00001). Действие хода — жизненный цикл:
 * объявили → идёт → закончилось, и единицу убирает **конец** (`shared/helpers/turn.js`). Поэтому
 * карточка показывает «2/2», пока действие идёт, и «1/2» после, а компенсировать числа нечем: сервер
 * отдаёт остаток из состояния как есть (`server/party.js: view`).
 */
const create = () => {
  createGame(
    {
      mapId: 'generated',
      mode: 'hotseat',
      heroes: [
        { heroId: 'medusa', team: 'A', order: 1, control: 'human' },
        { heroId: 'dorothy', team: 'B', order: 2, control: 'human' },
      ],
    },
    { testId: 'action_counter', testSeed: 5 },
  );
  return load('action_counter');
};

const placeAll = (state, playerId) => {
  let run = state;
  const p = player(run, playerId);
  const free = new Set(startAreaCellIds(run, playerId).map(String));
  free.delete(String(numberedCellId(run, playerId)));
  for (const fighter of p.fighters) {
    if (fighter.currentPosition != null) {
      free.delete(String(fighter.currentPosition));
      continue;
    }
    const cell = [...free][0];
    free.delete(cell);
    run = runAction(run, {
      type: 'PICK',
      kind: 'cell',
      id: Number(cell),
      fighterId: fighter.id,
      playerId,
    });
  }
  return run;
};

/** Начало хода Медузы: расстановка пройдена обеими сторонами, открыт выбор действия на 2/2. */
const turnOfMedusa = () => {
  let run = placeAll(placeAll(create(), 'medusa'), 'dorothy');
  for (const playerId of ['medusa', 'dorothy']) {
    run = runAction(run, { type: 'UI_OK', playerId });
  }
  for (let i = 0; i < 4 && runUi(run, 'medusa').phase !== 'choose'; i += 1) {
    run = runAction(run, { type: 'UI_OK', playerId: 'medusa' });
  }
  return run;
};

const shownActions = (state, playerId) => adaptPartyView(view(state, playerId)).actionsLeft;

describe('счётчик действий: списание видно после завершения действия', () => {
  it('идущее перемещение держит 2/2, завершённое показывает 1/2', () => {
    const turn = turnOfMedusa();
    expect(runUi(turn, 'medusa').phase).toBe('choose');
    expect(shownActions(turn, 'medusa')).toBe(2);

    const moving = runAction(turn, { type: 'PICK', kind: 'deck', playerId: 'medusa' });
    expect(moving.movement).not.toBeNull();
    expect(moving.movement.source).toBeNull();
    // действие идёт: остаток ещё полный, и карточка показывает те же два
    expect(moving.turn.actionsLeft).toBe(2);
    expect(moving.action).toMatchObject({ playerId: 'medusa', kind: 'movement', number: 1 });
    expect(shownActions(moving, 'medusa')).toBe(2);

    const closed = runAction(moving, { type: 'UI_OK', playerId: 'medusa' });
    expect(closed.movement).toBeNull();
    expect(closed.turn.actionsLeft).toBe(1);
    expect(closed.action).toBeNull();
    expect(shownActions(closed, 'medusa')).toBe(1);
  });

  it('чужой смотрит тот же счётчик: перемещение скрыто, но число то же', () => {
    const moving = runAction(turnOfMedusa(), { type: 'PICK', kind: 'deck', playerId: 'medusa' });

    expect(view(moving, 'dorothy').movement).toBeNull();
    expect(shownActions(moving, 'dorothy')).toBe(2);
  });

  it('номер действия виден правилам, а счётчик «после действия» — боту', () => {
    const moving = runAction(turnOfMedusa(), { type: 'PICK', kind: 'deck', playerId: 'medusa' });

    // остаток в состоянии ещё не списан, а по счёту первое действие уже занято
    expect(moving.turn.actionsLeft).toBe(2);
    expect(remainingActions(moving)).toBe(1);
  });
});
