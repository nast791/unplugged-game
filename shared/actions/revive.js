import { STATUS_IDS } from '#shared/constants/statuses.js';
import { findPlayer } from '#shared/helpers/base.js';
import { fighterMatchesBinding } from '#shared/helpers/cards.js';
import { findNode } from '#shared/helpers/placement.js';
import { occupiedCellIds } from '#shared/helpers/turn.js';
/**
 * REVIVE_FIGHTER — вернуть убитого бойца на поле: боец берётся из `player.lost`, получает здоровье
 * и встаёт на свободную клетку. По умолчанию здоровье полное (`startHp`) — так работает «воскресите
 * убитую Гарпию» (`medusa_11`) и общая «Подмога»; `hp` задаёт возврат с конкретным здоровьем
 * («Вечность» Снежной королевы поднимает ворону с 1 hp) и выше начального не поднимает.
 * params: { playerId, group, groups, cellId, hp }
 * Привязка `group` — id/группа бойца (как `card.fighter`), чтобы не поднять не того, кого нужно;
 * `groups` — список привязок (можно прямо объекты факта LOST `{ fighterId, group }`): подходит любой.
 */
export const REVIVE_FIGHTER = (partyState, action = {}) => {
  const playerId = action.playerId ?? partyState.turn?.playerId;
  const player = findPlayer(partyState, playerId);
  if (!player) throw new Error(`REVIVE_FIGHTER: игрок ${playerId} не найден`);

  const raw = action.groups ?? action.group;
  const bindings = (Array.isArray(raw) ? raw : [raw]).map(entry => {
    if (entry == null) return null;
    if (typeof entry === 'object') return entry.fighterId ?? entry.group ?? entry.id ?? null;
    return entry;
  });

  const lost = player.lost ?? [];
  const index = lost.findIndex(fighter =>
    bindings.some(binding => fighterMatchesBinding(fighter, binding)),
  );
  if (index < 0) {
    throw new Error(`REVIVE_FIGHTER: у игрока ${playerId} нет убитого бойца "${action.group}"`);
  }

  // выбранная цель приходит из правила как `$picked`, а факт PICKED отдаёт список — берём первую клетку
  const rawCellId = Array.isArray(action.cellId) ? action.cellId[0] : action.cellId;
  const cellId = rawCellId == null ? null : String(rawCellId);
  if (cellId == null || cellId === '') {
    throw new Error('REVIVE_FIGHTER: нужна клетка (cellId)');
  }
  if (!findNode(partyState, cellId)) {
    throw new Error(`REVIVE_FIGHTER: клетка ${cellId} не найдена на карте`);
  }
  if (occupiedCellIds(partyState).has(cellId)) {
    throw new Error(`REVIVE_FIGHTER: клетка ${cellId} занята`);
  }

  const [fighter] = lost.splice(index, 1);
  const startHp = Number(fighter.startHp) || Number(fighter.currentHp) || 1;
  // возврат «с 1 здоровьем» — это параметр карты, а не свойство бойца: без `hp` движок ставит полное
  const wanted = action.hp == null ? startHp : Math.trunc(Number(action.hp));
  const hp = Number.isFinite(wanted) && wanted > 0 ? Math.min(wanted, startHp) : startHp;

  // тело возвращается **чистым**: статусы, которые висели на нём в момент гибели (Ослепление, Заморозка),
  // умирают вместе с трупом — иначе возврат приносил бы на поле чужую помеху, поставленную до смерти
  const revived = { ...fighter, currentHp: hp, currentPosition: cellId };
  delete revived.statuses;
  // признак «свита ушла вместе с героем» относится к прошлой смерти, а не к вернувшемуся бойцу
  delete revived.removedWithHero;
  for (const statusId of STATUS_IDS) delete revived[statusId];

  player.lost = lost;
  player.fighters = [...player.fighters, revived];

  return partyState;
};

export default REVIVE_FIGHTER;
