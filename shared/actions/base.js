import { findPlayer } from '#shared/helpers/base.js';
import { nextOutSeq } from '#shared/helpers/stats.js';

/**
 * Базовые манипуляторы состояния партии и хода.
 */

/**
 * SET_ACTIONS — изменить остаток действий хода.
 * params: { playerId, delta } — карта или способность «+1 действие»: +1.
 * Объявление действия остаток **не трогает**: оно открывает действие (`openAction`), а списывает единицу
 * его конец (`finishAction`), поэтому итоги прошлого действия снимает объявление нового
 * (`shared/helpers/turn.js: openAction`), а не этот экшен.
 *
 * `to` вместо `delta` задаёт остаток целиком: «закончите ход оппонента» — это `{ to: 0 }`. До нуля
 * через `delta` не выразить (сколько именно осталось, правило не знает), поэтому абсолютная запись
 * живёт здесь же — она считается тем же `delta` и проходит те же проверки.
 */
export const SET_ACTIONS = (partyState, action = {}) => {
  const playerId = action.playerId ?? partyState.turn?.playerId;
  if (playerId == null) throw new Error('SET_ACTIONS: нужен playerId');
  if (!findPlayer(partyState, playerId)) {
    throw new Error(`SET_ACTIONS: игрок ${playerId} не найден`);
  }

  const left = Number(partyState.turn?.actionsLeft) || 0;

  let delta = Number(action.delta);
  if (action.to != null) {
    if (action.delta != null) {
      throw new Error('SET_ACTIONS: нужно что-то одно — delta или to');
    }
    const to = Number(action.to);
    if (!Number.isInteger(to) || to < 0) {
      throw new Error('SET_ACTIONS: to — целое число действий не меньше 0');
    }
    delta = to - left;
    // остаток уже такой: «закончить ход» на нуле действий — не ошибка и не событие
    if (delta === 0) return partyState;
  }

  if (!Number.isInteger(delta) || delta === 0) {
    throw new Error('SET_ACTIONS: нужен целый ненулевой delta');
  }

  if (left + delta < 0) {
    throw new Error(`SET_ACTIONS: у игрока ${playerId} нет действий (осталось ${left})`);
  }

  partyState.turn = {
    ...partyState.turn,
    actionsLeft: left + delta,
    // выданное сверх лимита действие растёт и в общем счёте хода: на него смотрит факт AP
    // (`action`) — «какое по счёту действие идёт сейчас»
    actionsTotal:
      delta > 0
        ? (Number(partyState.turn?.actionsTotal) || 0) + delta
        : partyState.turn?.actionsTotal,
  };
  return partyState;
};

export default SET_ACTIONS;

/** Поля бонусов хода: `state.turn.bonus[key]`; следующий удар Евы читает `attack`. */
const TURN_BONUS_KEYS = ['movement', 'attack', 'defense', 'actions'];

/**
 * SET_TURN_BONUS — прибавка/штраф к одному из бонусов текущего хода.
 * params: { key, delta } | { key, to }.
 *
 * `attack` — следующий удар активного игрока (его забирает `resolveCombat`, строка «следующая атака»).
 * Остальные поля — общая форма на будущее; ход начинает их нулями (`turnStart`), поэтому бонус не
 * переживает смену хода. `actions` здесь меняет только `turn.bonus.actions`, а не остаток действий:
 * для остатка есть `SET_ACTIONS`.
 */
export const SET_TURN_BONUS = (partyState, action = {}) => {
  const key = String(action.key ?? '');
  if (!TURN_BONUS_KEYS.includes(key)) {
    throw new Error(`SET_TURN_BONUS: неизвестный бонус "${key}" (нужны ${TURN_BONUS_KEYS.join(' | ')})`);
  }

  const current = Number(partyState.turn?.bonus?.[key]) || 0;
  let next = current;
  if (action.to != null) {
    if (action.delta != null) {
      throw new Error('SET_TURN_BONUS: нужно что-то одно — delta или to');
    }
    const to = Number(action.to);
    if (!Number.isInteger(to) || to < 0) {
      throw new Error('SET_TURN_BONUS: to — целое число не меньше 0');
    }
    next = to;
  } else {
    const delta = Number(action.delta);
    if (!Number.isInteger(delta) || delta === 0) {
      throw new Error('SET_TURN_BONUS: нужен целый ненулевой delta');
    }
    next = current + delta;
    if (next < 0) {
      throw new Error(`SET_TURN_BONUS: бонус "${key}" не может стать меньше 0`);
    }
  }

  partyState.turn = {
    ...partyState.turn,
    bonus: {
      movement: 0,
      defense: 0,
      actions: 0,
      ...(partyState.turn?.bonus ?? {}),
      [key]: next,
    },
  };
  return partyState;
};

/**
 * SET_RESIGNED — игрок сдался: выходит из партии, его бойцы уходят с поля.
 * params: { playerId, reason? } — `reason` ('menu' | 'timeout') пишет клиент: он один знает, почему
 * отправил сдачу, а окно поражения по ней выбирает строку под заголовком.
 */
export const SET_RESIGNED = (partyState, action = {}) => {
  const playerId = action.playerId ?? partyState.turn?.playerId;
  const player = findPlayer(partyState, playerId);
  if (!player) throw new Error(`SET_RESIGNED: игрок ${playerId} не найден`);
  if (player.resigned) throw new Error('SET_RESIGNED: игрок уже сдался');

  player.resigned = true;
  player.fighters = [];
  player.resignReason = action.reason == null ? null : String(action.reason);
  // номер выбывания: когда сдались все, победителем становится сдавшийся последним
  player.outSeq = nextOutSeq(partyState);
  return partyState;
};
