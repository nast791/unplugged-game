import { describe, expect, it } from 'vitest';
import { REVIVE_FIGHTER } from '#shared/actions/revive.js';
import { SET_HEALTH } from '#shared/actions/health.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * REVIVE_FIGHTER — вернуть убитого бойца на поле: боец берётся из `player.lost`, получает здоровье
 * и встаёт на свободную клетку. По умолчанию здоровье полное (`startHp`); `hp` задаёт возврат с
 * конкретным здоровьем и выше начального не поднимает. Тело возвращается чистым: статусы, которые
 * висели на нём в момент гибели, умирают вместе с трупом.
 */
describe('REVIVE_FIGHTER', () => {
  /** Помощник убит: лежит в `lost` с номером выбывания и клеткой гибели. */
  const withFallenPawn = () => {
    const state = createState();
    player(state, '0').fighters[1].startHp = 4;
    SET_HEALTH(state, { fighterId: 'pawn', delta: -4, playerId: '1' });
    return state;
  };

  const fighterOf = (state, id) =>
    player(state, '0').fighters.find(entry => entry.id === id) ?? null;

  it('поднимает бойца с полным здоровьем на свободную клетку', () => {
    const state = withFallenPawn();
    expect(fighterOf(state, 'pawn')).toBeNull();

    REVIVE_FIGHTER(state, { playerId: '0', group: 'pawn', cellId: '9' });

    expect(fighterOf(state, 'pawn')).toMatchObject({ currentHp: 4, currentPosition: '9' });
    expect(player(state, '0').lost.map(entry => entry.id)).toEqual([]);
  });

  it('`hp` задаёт возврат с конкретным здоровьем и не поднимает выше начального', () => {
    const withOne = withFallenPawn();
    REVIVE_FIGHTER(withOne, { playerId: '0', group: 'pawn', cellId: '9', hp: 1 });
    expect(fighterOf(withOne, 'pawn').currentHp).toBe(1);

    const tooMuch = withFallenPawn();
    REVIVE_FIGHTER(tooMuch, { playerId: '0', group: 'pawn', cellId: '9', hp: 99 });
    expect(fighterOf(tooMuch, 'pawn').currentHp).toBe(4);
  });

  it('возврат снимает статусы, висевшие на бойце в момент гибели', () => {
    const state = withFallenPawn();
    player(state, '0').lost[0].statuses = { frozen: { until: 'turnEnd' } };

    REVIVE_FIGHTER(state, { playerId: '0', group: 'pawn', cellId: '9' });

    expect(fighterOf(state, 'pawn').statuses).toBeUndefined();
  });

  it('`groups` принимает объекты факта LOST', () => {
    const state = withFallenPawn();

    REVIVE_FIGHTER(state, {
      playerId: '0',
      groups: [{ fighterId: 'pawn', group: 'pawn' }],
      cellId: 9,
    });

    expect(fighterOf(state, 'pawn')).toBeTruthy();
  });

  it('клетку принимает списком — так её отдаёт факт PICKED', () => {
    const state = withFallenPawn();
    REVIVE_FIGHTER(state, { playerId: '0', group: 'pawn', cellId: ['9'] });
    expect(fighterOf(state, 'pawn').currentPosition).toBe('9');
  });

  it('отклоняет отсутствующего убитого, занятую и неизвестную клетку', () => {
    const state = withFallenPawn();

    expect(() =>
      REVIVE_FIGHTER(state, { playerId: '0', group: 'alpha', cellId: '9' }),
    ).toThrow(/нет убитого/);
    expect(() => REVIVE_FIGHTER(state, { playerId: '0', group: 'pawn' })).toThrow(/нужна клетка/);
    expect(() =>
      REVIVE_FIGHTER(state, { playerId: '0', group: 'pawn', cellId: '777' }),
    ).toThrow(/не найдена/);
    // 8 держит alpha
    expect(() =>
      REVIVE_FIGHTER(state, { playerId: '0', group: 'pawn', cellId: '8' }),
    ).toThrow(/занята/);
  });
});
