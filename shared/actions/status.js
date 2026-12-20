import { findFighter, findPlayer } from '#shared/helpers/base.js';
import { noteStatusApplied, noteStatusReceived } from '#shared/helpers/stats.js';
import {
  NEGATIVE_STATUS_IDS,
  STATUS_IDS,
  STATUS_UNTIL,
  STATUS_UNTIL_DEFAULT,
} from '#shared/constants/statuses.js';

/**
 * Статусы бойца, которые понимает движок. Список берётся из реестра (`shared/constants/statuses.js`):
 * там же название, иконка, описание и что статус запрещает, поэтому новый статус добавляется одним
 * файлом реестра, без правки этого действия.
 */
export const FIGHTER_STATUSES = STATUS_IDS;

const fighterIdsOf = action => {
  const raw = action.fighterIds ?? action.fighterId;
  if (raw == null) return [];
  return (Array.isArray(raw) ? raw : [raw])
    .map(entry => {
      if (entry == null) return null;
      if (typeof entry === 'object') return entry.fighterId ?? entry.id ?? null;
      return entry;
    })
    .filter(value => value != null)
    .map(String);
};

/**
 * SET_STATUS — статус бойца: `frozen` ставит «заморожен», `value: false` его снимает.
 * params: { playerId?, fighterIds, status, value, until }
 *
 * `until` — когда статус снимется сам (`shared/constants/statuses.js: STATUS_UNTIL`): `turnEnd` (по
 * умолчанию) — на ближайшем конце хода, `ownerTurnEnd` — в конце хода владельца бойца,
 * `sourceTurnEnd` — в конце **следующего** хода того, кто наложил (целый раунд: наложила Ева в свой ход —
 * статус переживает её конец хода и весь ход противника). Срок хранится на **экземпляре**
 * (`fighter.statuses[id].until`), потому что один и тот же `frozen` живёт по-разному: «Оцепенение»
 * ставит его в тот же ход, который и заканчивает, а заклинание «до конца его хода», сыгранное в свой
 * ход, должно пережить конец своего и сняться только у владельца. Для `sourceTurnEnd` вместе со сроком
 * запоминаются **кто наложил** (`by`) и **номер хода** (`atTurn`): без них движок снял бы статус в тот
 * же ход, которым его поставили, и «до конца следующего хода» превратилось бы в «до конца этого».
 * `ownerNextTurnEnd` — «до конца его следующего хода»: статус переживает конец текущего хода владельца
 * бойца, поэтому боец входит в свой следующий ход со статусом; запоминается только `atTurn`.
 *
 * Снимает статусы `shared/lifecycle/turnEnd.js` (`releaseStatuses`), а досрочно — это же действие с
 * `value: false`: любое другое условие снятия задаёт правило карты, а не статус.
 */
export const SET_STATUS = (partyState, action = {}) => {
  const status = String(action.status ?? '');
  if (!FIGHTER_STATUSES.includes(status)) {
    throw new Error(
      `SET_STATUS: неизвестный статус "${status}" (нужны ${FIGHTER_STATUSES.join(' | ')})`,
    );
  }

  const until = action.until == null ? STATUS_UNTIL_DEFAULT : String(action.until);
  if (!STATUS_UNTIL.includes(until)) {
    throw new Error(`SET_STATUS: неизвестный срок "${until}" (нужны ${STATUS_UNTIL.join(' | ')})`);
  }

  const ids = fighterIdsOf(action);
  const value = action.value !== false;
  // Чей статус: у разыгранной эффектной карты владелец важнее «кто сейчас кликает» — цель могли
  // выбрать после передачи хода, и `action.playerId` стал бы чужим. Срок считаем от розыгрыша карты
  // (`effect.openedTurn`), а не от момента клика: иначе «до конца следующего хода» съезжает.
  const effect = partyState.effect ?? null;
  const by =
    effect?.playerId ??
    (action.playerId == null ? (partyState.turn?.playerId ?? null) : action.playerId);
  const atTurn = Number(effect?.openedTurn) || Number(partyState.turn?.index) || 0;

  for (const fighterId of ids) {
    const { player: owner, fighter } = findFighter(partyState, fighterId);
    if (!fighter) throw new Error(`SET_STATUS: боец ${fighterId} не найден`);
    if (value) {
      noteStatusApplied(by == null ? null : findPlayer(partyState, by), status);
      noteStatusReceived(owner, status);
      // прямое поле старого вида убираем: иначе статус переживёт собственное снятие
      delete fighter[status];
      fighter.statuses = {
        ...(fighter.statuses ?? {}),
        [status]: {
          until,
          ...(until === 'sourceTurnEnd' ? { by: by == null ? null : String(by) } : {}),
          ...(until === 'sourceTurnEnd' || until === 'ownerNextTurnEnd' ? { atTurn } : {}),
        },
      };
    } else {
      if (fighter.statuses != null) {
        delete fighter.statuses[status];
        if (Object.keys(fighter.statuses).length === 0) delete fighter.statuses;
      }
      delete fighter[status];
    }
  }
  return partyState;
};

export default SET_STATUS;

/**
 * CLEAR_STATUSES — снять с бойца **все отрицательные** статусы разом («удалите все отрицательные
 * статусы со своего бойца»): `frozen`, `blinded` и любой будущий с `tone: 'negative'`.
 * params: { fighterIds }
 *
 * Что считается отрицательным, решает реестр (`NEGATIVE_STATUS_IDS`), а не карта: положительные
 * статусы действие не трогает — это не статусы бойца.
 */
export const CLEAR_STATUSES = (partyState, action = {}) => {
  const negative = NEGATIVE_STATUS_IDS;
  for (const fighterId of fighterIdsOf(action)) {
    const { fighter } = findFighter(partyState, fighterId);
    if (!fighter) throw new Error(`CLEAR_STATUSES: боец ${fighterId} не найден`);
    if (fighter.statuses != null) {
      for (const status of negative) delete fighter.statuses[status];
      if (Object.keys(fighter.statuses).length === 0) delete fighter.statuses;
    }
    // прямое поле старого вида (`fighter.frozen = true`) живёт отдельно от `statuses`
    for (const status of negative) delete fighter[status];
  }
  return partyState;
};
