import { describe, expect, it } from 'vitest';
import { SET_CELL_TERRAIN } from '#shared/actions/terrain.js';
import { nodeAllTerrains } from '#shared/helpers/placement.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * SET_CELL_TERRAIN — временная земля клетки. Она лежит отдельно от основной земли (`extraTerrain`),
 * а правила читают её через `nodeAllTerrains`. Владелец добавки — чьё правило её поставило: его конец
 * хода её и снимает. Какие земли существуют, движок не знает: неизвестную нарисует доска дефолтным цветом.
 */
describe('SET_CELL_TERRAIN', () => {
  const nodeOf = (state, id) => state.map.nodes.find(node => String(node.id) === String(id));

  it('добавляет временную землю и помнит владельца', () => {
    const state = createState();

    SET_CELL_TERRAIN(state, { playerId: '0', cellId: 9, terrain: 'lava' });

    expect(nodeOf(state, 9).extraTerrain).toEqual(['lava']);
    expect(nodeOf(state, 9).extraTerrainBy).toBe('0');
    expect(nodeAllTerrains(nodeOf(state, 9))).toEqual(['lava']);
    expect(player(state, '0').terrainsCreated).toEqual({ lava: 1 });
    // клетка знает и основную землю, если она была
    expect(nodeAllTerrains(nodeOf(state, 8))).toEqual([]);
  });

  it('ту же землю второй раз не добавляет и больше трёх земель не берёт', () => {
    const state = createState();
    SET_CELL_TERRAIN(state, { playerId: '0', cellId: 9, terrain: 'lava' });

    SET_CELL_TERRAIN(state, { playerId: '0', cellId: 9, terrain: 'lava' });
    expect(nodeOf(state, 9).extraTerrain).toEqual(['lava']);

    SET_CELL_TERRAIN(state, { playerId: '0', cellId: 9, terrain: 'ice' });
    SET_CELL_TERRAIN(state, { playerId: '0', cellId: 9, terrain: 'swamp' });
    SET_CELL_TERRAIN(state, { playerId: '0', cellId: 9, terrain: 'water' });

    expect(nodeOf(state, 9).extraTerrain).toEqual(['lava', 'ice', 'swamp']);
    expect(player(state, '0').terrainsCreated).toEqual({ lava: 1, ice: 1, swamp: 1 });
  });

  it('клетку принимает и по бойцу на ней', () => {
    const state = createState();

    SET_CELL_TERRAIN(state, { playerId: '0', cellId: 'alpha', terrain: 'lava' });

    expect(nodeOf(state, 8).extraTerrain).toEqual(['lava']);
  });

  it('clear по клетке снимает добавку', () => {
    const state = createState();
    SET_CELL_TERRAIN(state, { playerId: '0', cellId: 9, terrain: 'lava' });

    SET_CELL_TERRAIN(state, { op: 'clear', playerId: '0', cellId: 9 });

    expect(nodeOf(state, 9).extraTerrain).toBeUndefined();
    expect(nodeOf(state, 9).extraTerrainBy).toBeUndefined();
  });

  it('clear без клетки снимает добавки только ставящего правила', () => {
    const state = createState();
    SET_CELL_TERRAIN(state, { playerId: '0', cellId: 9, terrain: 'lava' });
    SET_CELL_TERRAIN(state, { playerId: '1', cellId: 10, terrain: 'ice' });

    SET_CELL_TERRAIN(state, { op: 'clear', playerId: '0' });

    expect(nodeOf(state, 9).extraTerrain).toBeUndefined();
    expect(nodeOf(state, 10).extraTerrain).toEqual(['ice']);
  });

  it('отклоняет неизвестный op и несуществующую клетку', () => {
    const state = createState();
    expect(() => SET_CELL_TERRAIN(state, { op: 'flood', playerId: '0', cellId: 9 })).toThrow(/op/);
    expect(() =>
      SET_CELL_TERRAIN(state, { playerId: '0', cellId: 'nope', terrain: 'lava' }),
    ).toThrow(/не найден/);
  });
});
