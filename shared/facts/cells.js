import {
  cellTerrains,
  fighterAreaCell,
  nodeAllTerrains,
  sharesArea,
} from '#shared/helpers/placement.js';
import { occupiedCellIds } from '#shared/helpers/turn.js';

/**
 * CELLS — клетки карты по фильтру. Нужно эффектам, которые ставят бойца на клетку:
 * «воскресите Гарпию на любой свободной клетке в области Медузы» (`medusa_11`).
 * params: { areaOf, areaOfCell, adjacentTo, terrain, free, min }
 * areaOf — в одной области с указанным бойцом (область = стихия его клетки, `.docs/terrain.md`);
 * areaOfCell — в одной области с указанной **клеткой**: принимает id клетки, объект факта с полем
 * `cellId` (`DEATH` отдаёт именно такой) или их список — берётся первая клетка. Так умение, которое
 * возвращает бойца после гибели, ограничивает возврат областью, где он погиб:
 * `CELLS { areaOfCell: '$death' }` (Ева, «Девять жизней»);
 * adjacentTo — **смежные клетке бойца** («Ева стоит тут же» не входит: смежность — это соседи клетки,
 * а не сама клетка): так «Инвентаризация поверхностей» Евы ставит чужого бойца рядом с ней;
 * terrain — клетки конкретной стихии ('forest', 'water', 'lava', ...) или их список
 * (`['lava', 'desert']` — «Пепельный покров» Ифрита: годится и лава, и пустыня);
 * free — только свободные клетки (по умолчанию да).
 */
const cellIdOf = value => {
  const first = Array.isArray(value) ? value[0] : value;
  if (first == null) return null;
  if (typeof first === 'object') return first.cellId == null ? null : String(first.cellId);
  return String(first);
};

/** Соседи клетки бойца: смежность берём у карты (`node.neighbors`), а не у координат. */
const adjacentOf = (state, fighterRef) => {
  const pinned = fighterAreaCell(state, fighterRef);
  if (pinned == null) return null;
  const node = (state.map?.nodes ?? []).find(entry => String(entry.id) === String(pinned));
  return new Set((node?.neighbors ?? []).map(String));
};

export const CELLS = (ctx, params = {}) => {
  const state = ctx.state ?? {};
  const nodes = state.map?.nodes ?? [];

  let pinnedCell = null;
  if (params.areaOf != null) {
    // боец вне поля берётся по клетке своей гибели (см. `fighterAreaCell`)
    pinnedCell = fighterAreaCell(state, params.areaOf);
    if (pinnedCell == null || cellTerrains(state, pinnedCell).length === 0) {
      return { ok: false, value: [] };
    }
  }

  if (params.areaOfCell != null) {
    const cellId = cellIdOf(params.areaOfCell);
    if (cellId == null || cellTerrains(state, cellId).length === 0) {
      return { ok: false, value: [] };
    }
    pinnedCell = cellId;
  }

  let adjacent = null;
  if (params.adjacentTo != null) {
    adjacent = adjacentOf(state, params.adjacentTo);
    if (adjacent == null) return { ok: false, value: [] };
  }

  const terrain =
    params.terrain == null
      ? null
      : (Array.isArray(params.terrain) ? params.terrain : [params.terrain]).map(String);
  const freeOnly = params.free !== false;
  const occupied = freeOnly ? occupiedCellIds(state) : new Set();

  const cells = nodes
    .filter(node => node?.id != null)
    .filter(
      node =>
        terrain == null || nodeAllTerrains(node).some(value => terrain.includes(String(value))),
    )
    .filter(node => pinnedCell == null || sharesArea(state, pinnedCell, node.id))
    .filter(node => adjacent == null || adjacent.has(String(node.id)))
    .map(node => String(node.id))
    .filter(cellId => !occupied.has(cellId));

  const min = params.min ?? 0;
  return { ok: cells.length >= min, value: cells };
};

export default CELLS;
