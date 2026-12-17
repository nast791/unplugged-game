import { bfsDistance } from '#shared/helpers/board.js';
import { blockingStatus, effectiveAttackRange, hasStatus } from '#shared/constants/statuses.js';
import { findFighter, findPlayer, isTeamFormat, playerByRole } from '#shared/helpers/base.js';
import {
  cellTerrain,
  cellTerrains,
  fighterAreaCell,
  sharesArea,
} from '#shared/helpers/placement.js';

const sortedPlayers = state =>
  [...(state.players ?? [])].sort(
    (left, right) => Number(left.order ?? 0) - Number(right.order ?? 0),
  );

/** Роль игрока относительно владельца: any | self | opponent | teammate. */
const sideMatches = (state, side, ownerId, player) => {
  if (side === 'any') return true;

  const isOwner = ownerId != null && String(player.id) === ownerId;
  if (side === 'self') return isOwner;

  const owner = isOwner ? player : findPlayer(state, ownerId);
  const sameTeam =
    isTeamFormat(state) &&
    owner?.team != null &&
    player.team != null &&
    String(owner.team) === String(player.team);

  if (side === 'teammate') return !isOwner && sameTeam;
  if (side === 'opponent') return !isOwner && !sameTeam;
  return true;
};

/**
 * Бойцы на поле по фильтру.
 * params: { side, of, type, group, fighterIds, excludeFighterIds, alive, placed, areaOf, terrain, reachableTo, adjacentTo,
 *           withinOf, within, movedThisTurn, dealtDamageThisTurn, frozen, status }
 * side: 'any' — все, 'self' — свои, 'opponent' — бойцы ВСЕХ врагов (в команде — всех чужих команд),
 * 'teammate' — союзники без себя;
 * of — бойцы одного игрока (id), например противника в этой битве: `COMBAT { player: 'opponent' }` → `of: '$enemy'`;
 * group — помощники одного вида (у трёх Гарпий id `harpies_1..3`, группа `harpies`);
 * fighterIds — конкретные бойцы (например, «мой боец из этого боя ещё на поле»);
 * excludeFighterIds — кого выбросить из списка (например, «все бойцы в области Евы, кроме самой Евы»);
 * areaOf — в одной области с указанным бойцом (область = земля клетки, `.docs/terrain.md`); боец вне
 * поля берётся по клетке своей гибели (`fighterAreaCell`), так что «в области Евы» работает и после
 * её смерти в битве;
 * terrain — бойцы, стоящие на клетке с этой землёй (двухцветная клетка считается в обеих);
 * reachableTo — кто дотягивается до него своей attackRange;
 * adjacentTo — кто стоит ровно на соседней с ним клетке (своя клетка не считается);
 * withinOf — центр радиуса (боец), within — радиус в шагах поля: «все бойцы в радиусе 2 клеток
 * от Ифрита» («Сжечь всех дотла»), своя клетка в радиус не входит;
 * movedThisTurn — двигался ли боец в этом ходу; dealtDamageThisTurn — наносил ли он урон в этом ходу;
 * frozen — стоит ли на нём статус «заморожен»;
 * status — стоит ли на нём названный статус (`status: 'blinded'`: «если цель под Ослеплением»).
 */
export const queryFighters = (state, params = {}, { ownerPlayerId } = {}) => {
  const ownerId = ownerPlayerId == null ? null : String(ownerPlayerId);
  const side = params.of == null ? (params.side ?? 'any') : 'of';
  const onlyPlayerId = params.of == null ? null : String(params.of);
  const aliveOnly = params.alive !== false;
  const placedOnly = params.placed !== false;
  const nodes = state.map?.nodes ?? [];

  let areaCellId = null;
  if (params.areaOf != null) {
    // своего бойца ищем по клетке; если он уже вне поля — по клетке гибели («в области Евы» после
    // её смерти в битве: она вернётся в эту же область)
    areaCellId = fighterAreaCell(state, params.areaOf);
    if (areaCellId == null) return [];
    if (cellTerrains(state, areaCellId).length === 0) return [];
  }

  const terrain = params.terrain == null ? null : String(params.terrain);

  let reference = null;
  if (params.reachableTo != null) {
    reference = findFighter(state, params.reachableTo).fighter;
    if (!reference || reference.currentPosition == null) return [];
  }

  let adjacentCell = null;
  if (params.adjacentTo != null) {
    const { fighter } = findFighter(state, params.adjacentTo);
    if (!fighter || fighter.currentPosition == null) return [];
    adjacentCell = fighter.currentPosition;
  }

  let withinCell = null;
  let withinSteps = 0;
  if (params.withinOf != null) {
    const { fighter } = findFighter(state, params.withinOf);
    if (!fighter || fighter.currentPosition == null) return [];
    withinCell = fighter.currentPosition;
    withinSteps = Number(params.within ?? 1);
  }

  const out = [];
  for (const player of sortedPlayers(state)) {
    if (onlyPlayerId != null) {
      if (String(player.id) !== onlyPlayerId) continue;
    } else if (!sideMatches(state, side, ownerId, player)) {
      continue;
    }

    for (const fighter of player.fighters ?? []) {
      if (placedOnly && fighter.currentPosition == null) continue;
      if (aliveOnly && Number(fighter.currentHp) <= 0) continue;
      if (params.type != null && fighter.type !== params.type) continue;
      if (params.group != null && String(fighter.group ?? '') !== String(params.group)) {
        continue;
      }
      // «двигался в этом ходу» — флаг бойца (ставит SET_FIGHTER_CELL, снимает начало хода)
      if (params.movedThisTurn != null && Boolean(fighter.movedThisTurn) !== params.movedThisTurn) {
        continue;
      }
      // «наносил урон в этом ходу» — второй флаг бойца (ставит SET_HEALTH, снимает начало хода):
      // по нему читается условие «герой не наносил урон» (умение Анубиса)
      if (
        params.dealtDamageThisTurn != null &&
        Boolean(fighter.dealtDamageThisTurn) !== params.dealtDamageThisTurn
      ) {
        continue;
      }
      // «заморожен» — статус бойца (ставит `SET_STATUS`, снимает конец хода по сроку статуса)
      if (params.frozen != null && hasStatus(fighter, 'frozen') !== params.frozen) {
        continue;
      }
      // «здоровья не больше N» — порог по остатку (`hpMax: 6`): так читается условие «если у героя
      // 6 или меньше здоровья» (карта Евы «Я вижу дно!»)
      if (params.hpMax != null && (Number(fighter.currentHp) || 0) > Number(params.hpMax)) {
        continue;
      }
      // «его можно перенести» — запрет даёт реестр статусов (`blockingStatus(fighter, 'teleport')`):
      // заморозка закрывает и шаг, и перенос, а будущий статус «только не двигаться» перенос разрешит
      if (params.canTeleport === true && blockingStatus(fighter, 'teleport') != null) {
        continue;
      }
      // «стоит ли на нём статус X» — любой статус из реестра (`status: 'blinded'`): так читается
      // условие «если цель под Ослеплением»
      if (params.status != null && !hasStatus(fighter, params.status)) {
        continue;
      }
      if (
        params.excludeFighterIds != null &&
        (Array.isArray(params.excludeFighterIds)
          ? params.excludeFighterIds
          : [params.excludeFighterIds])
          .map(entry =>
            entry != null && typeof entry === 'object' ? (entry.fighterId ?? entry.id) : entry,
          )
          .map(String)
          .includes(String(fighter.id))
      ) {
        continue;
      }
      if (
        params.fighterIds != null &&
        !(Array.isArray(params.fighterIds) ? params.fighterIds : [params.fighterIds])
          // значение приходит и строкой, и объектом факта (`FIGHTERS` → `{ fighterId }`)
          .map(entry =>
            entry != null && typeof entry === 'object' ? (entry.fighterId ?? entry.id) : entry,
          )
          .map(String)
          .includes(String(fighter.id))
      ) {
        continue;
      }
      if (terrain != null && !cellTerrains(state, fighter.currentPosition).includes(terrain)) {
        continue;
      }
      if (areaCellId != null && !sharesArea(state, areaCellId, fighter.currentPosition)) {
        continue;
      }
      if (reference) {
        // дальность с поправкой на статусы: «Ослепление» оставляет бойцу одну клетку
        const range = effectiveAttackRange(fighter);
        const distance = bfsDistance(
          nodes,
          fighter.currentPosition,
          reference.currentPosition,
          range,
        );
        if (distance > range) continue;
      }
      if (adjacentCell != null) {
        const distance = bfsDistance(nodes, fighter.currentPosition, adjacentCell, 1);
        if (distance === 0 || distance > 1) continue;
      }
      if (withinCell != null) {
        const distance = bfsDistance(nodes, fighter.currentPosition, withinCell, withinSteps);
        if (distance === 0 || distance > withinSteps) continue;
      }

      out.push({
        fighterId: String(fighter.id),
        playerId: String(player.id),
        name: fighter.name || fighter.id,
        type: fighter.type,
        position: fighter.currentPosition,
        terrain: cellTerrain(state, fighter.currentPosition),
      });
    }
  }

  return out;
};

/** FIGHTERS — бойцы по фильтру; params.min — минимальный размер списка, params.max — максимальный. */
export const FIGHTERS = (ctx, params = {}) => {
  const ownerPlayerId = ctx.player?.id ?? ctx.state?.turn?.playerId;
  // `of` понимает и id игрока, и роль (`opponent`, `self`): вне боя роль отвечает «тот, кто напротив»
  const resolved =
    params.of == null
      ? params
      : { ...params, of: playerByRole(ctx.state, ownerPlayerId, params.of) };
  const list = queryFighters(ctx.state, resolved, { ownerPlayerId });
  const min = params.min ?? 0;
  const max = params.max == null ? Infinity : Number(params.max);
  return { ok: list.length >= min && list.length <= max, value: list };
};

export default FIGHTERS;
