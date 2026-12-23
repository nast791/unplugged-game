import { findFighter, findPlayer } from '#shared/helpers/base.js';
import { blockingStatus } from '#shared/constants/statuses.js';
import { cellTerrains, findNode } from '#shared/helpers/placement.js';
import { addStat, noteVisitedTerrains } from '#shared/helpers/stats.js';

/**
 * SET_FIGHTER_CELL — позиция бойца: поставить на клетку или снять с поля (cellId = null).
 * Один кирпич и для расстановки, и для шага: кто, куда и когда может — условия фазы.
 * params: { fighterId, cellId, start, teleport, ignoreForbids } — start: true пишет и startPosition
 * (расстановка), teleport: true — постановка без прохода (обмен местами, возврат, карта-телепорт):
 * движением не считается и `movedThisTurn` не ставит (правило владельца). ignoreForbids: true при
 * teleport — обмен, на который не действуют запреты на телепортацию (умение Дороти).
 */
export const SET_FIGHTER_CELL = (partyState, action = {}) => {
  // выбранная цель приходит из правила как `$picked`, а факт PICKED отдаёт список — берём первую клетку
  // (так же разбирает клетку REVIVE_FIGHTER). Само значение не приводим: у карт-задач id клеток числовые
  const cellId = Array.isArray(action.cellId)
    ? (action.cellId[0] ?? null)
    : (action.cellId ?? null);
  const { fighterId } = action;
  if (fighterId == null) throw new Error('SET_FIGHTER_CELL: нужен fighterId');

  const { player, fighter, index } = findFighter(partyState, fighterId);
  if (!fighter) {
    throw new Error(`SET_FIGHTER_CELL: боец "${fighterId}" не найден`);
  }

  if (cellId != null && !findNode(partyState, cellId)) {
    throw new Error(`SET_FIGHTER_CELL: клетка "${cellId}" не найдена на карте`);
  }

  // статус запрещает шаг и/или телепорт («заморожен» — оба): что именно, знает реестр статусов.
  // ignoreForbids снимает запрет только у телепорта — так «Серебряные башмачки» Дороти меняют пару
  // даже под заморозкой («на это умение не действуют никакие запреты на телепортацию»)
  const ignoringTeleportBan = action.ignoreForbids === true && action.teleport === true;
  if (
    action.start !== true &&
    !ignoringTeleportBan &&
    blockingStatus(fighter, action.teleport === true ? 'teleport' : 'move') != null
  ) {
    throw new Error(`SET_FIGHTER_CELL: боец "${fighterId}" заморожен`);
  }

  const position = cellId ?? null;
  const moved = position != null && String(position) !== String(fighter.currentPosition ?? '');
  const next = { ...fighter, currentPosition: position };
  if (action.start === true) next.startPosition = position;
  if (position != null) noteVisitedTerrains(player, cellTerrains(partyState, position));
  // шаг по полю (не расстановка и не телепорт) помечает бойца: «двигался в этом ходу» — условие
  // «Наотмаши», «Разбега» и умения Анубиса
  if (action.start !== true && action.teleport !== true && moved) next.movedThisTurn = true;
  player.fighters[index] = next;

  if (
    action.teleport === true &&
    action.start !== true &&
    moved &&
    action.skipTeleportStat !== true
  ) {
    const actor = action.playerId == null ? player : findPlayer(partyState, action.playerId);
    if (actor) addStat(actor, 'teleports', 1);
  }

  return partyState;
};

export default SET_FIGHTER_CELL;
