import { describe, expect, it } from 'vitest';
import { SET_FIGHTER_CELL } from '#shared/actions/fighter.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * SET_FIGHTER_CELL — позиция бойца. Один кирпич и для расстановки (`start`), и для шага, и для
 * телепорта: разница только в том, пишет ли он `startPosition` и помечает ли бойца двигавшимся.
 * Запрет на шаг и на телепорт приходит из реестра статусов, а `ignoreForbids` снимает его только
 * у телепорта (умение Дороти).
 */
describe('SET_FIGHTER_CELL', () => {
  const fighterOf = (state, id = 'alpha') =>
    player(state, '0').fighters.find(fighter => fighter.id === id);

  it('переносит бойца, start пишет startPosition', () => {
    const state = createState();
    SET_FIGHTER_CELL(state, { fighterId: 'alpha', cellId: 9 });
    expect(fighterOf(state).currentPosition).toBe(9);
    expect(fighterOf(state).startPosition).toBeUndefined();

    SET_FIGHTER_CELL(state, { fighterId: 'alpha', cellId: 10, start: true });
    expect(fighterOf(state).startPosition).toBe(10);
  });

  it('cellId null снимает бойца с поля', () => {
    const state = createState();
    SET_FIGHTER_CELL(state, { fighterId: 'alpha', cellId: null, start: true });
    expect(fighterOf(state).currentPosition).toBeNull();
    expect(fighterOf(state).startPosition).toBeNull();
  });

  it('шаг помечает «двигался в этом ходу», телепорт и расстановка — нет', () => {
    const state = createState();
    SET_FIGHTER_CELL(state, { fighterId: 'alpha', cellId: 9 });
    expect(fighterOf(state).movedThisTurn).toBe(true);

    const teleported = createState();
    SET_FIGHTER_CELL(teleported, { fighterId: 'alpha', cellId: 9, teleport: true });
    expect(fighterOf(teleported).movedThisTurn).toBeUndefined();

    const placed = createState();
    SET_FIGHTER_CELL(placed, { fighterId: 'alpha', cellId: 9, start: true });
    expect(fighterOf(placed).movedThisTurn).toBeUndefined();
  });

  it('стоящего на месте бойца «двигавшимся» не помечает', () => {
    const state = createState();
    SET_FIGHTER_CELL(state, { fighterId: 'alpha', cellId: 8 });
    expect(fighterOf(state).movedThisTurn).toBeUndefined();
  });

  it('статус запрещает шаг, а ignoreForbids снимает запрет только у телепорта', () => {
    const frozen = state => {
      state.players[0].fighters[0].statuses = { frozen: { until: 'turnEnd' } };
      return state;
    };

    expect(() =>
      SET_FIGHTER_CELL(frozen(createState()), { fighterId: 'alpha', cellId: 9 }),
    ).toThrow(/заморожен/);
    expect(() =>
      SET_FIGHTER_CELL(frozen(createState()), { fighterId: 'alpha', cellId: 9, teleport: true }),
    ).toThrow(/заморожен/);
    // телепорт под ignoreForbids — обмен, на который запреты не действуют
    expect(() =>
      SET_FIGHTER_CELL(frozen(createState()), {
        fighterId: 'alpha',
        cellId: 9,
        teleport: true,
        ignoreForbids: true,
      }),
    ).not.toThrow();
  });

  it('запоминает земли посещённых клеток', () => {
    const state = createState();
    state.map.nodes[0].terrain = 'jungle';
    state.map.nodes[1].terrain = ['desert', 'lava'];

    SET_FIGHTER_CELL(state, { fighterId: 'alpha', cellId: 8 });
    expect(player(state, '0').visitedTerrains).toEqual(['jungle']);

    SET_FIGHTER_CELL(state, { fighterId: 'alpha', cellId: 9 });
    expect(player(state, '0').visitedTerrains).toEqual(['jungle', 'desert', 'lava']);
  });

  it('клетку принимает списком — так её отдаёт факт PICKED', () => {
    const state = createState();
    SET_FIGHTER_CELL(state, { fighterId: 'alpha', cellId: [10] });
    expect(fighterOf(state).currentPosition).toBe(10);
  });

  it('отклоняет неизвестного бойца и клетку', () => {
    const state = createState();
    expect(() => SET_FIGHTER_CELL(state, { fighterId: 'nope', cellId: 8 })).toThrow(/не найден/);
    expect(() => SET_FIGHTER_CELL(state, { fighterId: 'alpha', cellId: 777 })).toThrow(/клетка/);
    expect(() => SET_FIGHTER_CELL(state, { cellId: 8 })).toThrow(/fighterId/);
  });
});
