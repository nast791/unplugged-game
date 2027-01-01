import { SET_ACTIONS, SET_RESIGNED } from '#shared/actions/base.js';
import { SET_COMBAT } from '#shared/actions/combat.js';
import { SET_MOVEMENT } from '#shared/actions/movement.js';
import { SET_TARGETING } from '#shared/actions/targeting.js';
import {
  advanceCombat,
  resumeEffectChoice,
  resumeEffectResult,
  runEffectMoment,
  stepBattle,
} from '#shared/cards/run.js';
import { isCombatParticipant, soleHumanPlayerIds } from '#shared/helpers/combat.js';
import { finishAction } from '#shared/helpers/turn.js';
import { endGameIfFinished } from '#shared/helpers/turn.js';

export const UI_OK = (partyState, action, phase) => {
  if (!phase?.ok?.onPress) {
    throw new Error('UI_OK: нет активной фазы');
  }
  return phase.ok.onPress(partyState, action);
};

export const UI_BACK = (partyState, action, phase) => {
  if (!phase?.back?.onPress) {
    throw new Error('UI_BACK: нет активной фазы');
  }
  return phase.back.onPress(partyState, action);
};

/**
 * Выбор вариантов эффекта показан всем на паузе — можно применять правила `picked`. Клиент шлёт это
 * после паузы на чтение; без ожидания действие ничего не делает, поэтому повторный клик безопасен.
 */
export const UI_EFFECT_CHOICE = (partyState, action = {}) => {
  if (partyState?.effect?.awaitingChoice !== true) return partyState;
  const seq = Number(action.seq);
  if (Number.isFinite(seq) && Number(partyState.effect.choiceReveal?.seq) !== seq) {
    return partyState;
  }
  return endGameIfFinished(resumeEffectChoice(partyState));
};

/**
 * Карта эффекта показана — теперь применяем её свойства. Клиент шлёт это действие после анимации;
 * без ожидания (`awaitingReveal`) оно ничего не делает, поэтому повторный клик безопасен.
 */
export const UI_EFFECT_REVEAL = (partyState, action = {}) => {
  if (partyState?.effect?.awaitingReveal !== true) return partyState;
  const seq = Number(action.seq);
  if (Number.isFinite(seq) && Number(partyState.effectReveal?.seq) !== seq) return partyState;
  delete partyState.effect.awaitingReveal;
  if (partyState.effectReveal) {
    partyState.effectReveal = { ...partyState.effectReveal, awaiting: false };
  }
  const state = runEffectMoment(partyState, 'effect');
  if (!state.targeting && !state.movement && state.effect?.awaitingResult !== true) {
    state.effect = null;
  }
  return endGameIfFinished(state);
};

/**
 * Карта усиления перемещения показана — снимаем паузу. Без ожидания (`awaiting`) действие
 * ничего не делает, поэтому повторный клик безопасен.
 */
export const UI_DISCARD_REVEAL = (partyState, action = {}) => {
  if (partyState?.discardReveal?.awaiting !== true) return partyState;
  const seq = Number(action.seq);
  if (Number.isFinite(seq) && Number(partyState.discardReveal?.seq) !== seq) return partyState;
  partyState.discardReveal = { ...partyState.discardReveal, awaiting: false };
  if (partyState.movement?.bonusAwaiting === true) delete partyState.movement.bonusAwaiting;
  return partyState;
};

/**
 * Урон эффекта показан всем на паузе — можно продолжать очередь его шагов. Без ожидания
 * (`awaitingResult`) действие ничего не делает, поэтому повторный клик безопасен.
 */
export const UI_EFFECT_RESULT = (partyState, action = {}) => {
  if (partyState?.effect?.awaitingResult !== true) return partyState;
  const seq = Number(action.seq);
  if (Number.isFinite(seq) && Number(partyState.effect.resultReveal?.seq) !== seq) {
    return partyState;
  }
  return endGameIfFinished(resumeEffectResult(partyState));
};

/** Карты битвы перевёрнуты клиентом: можно готовить первый шаг свойств. */
export const UI_BATTLE_REVEAL = partyState => {
  if (partyState?.combat?.awaitingReveal !== true) return partyState;
  delete partyState.combat.awaitingReveal;
  return endGameIfFinished(advanceCombat(partyState));
};

/** Строка свойства показана — применяем подготовленный шаг и готовим следующий. */
export const UI_BATTLE_STEP = partyState => {
  if (partyState?.combat?.awaitingStep == null) return partyState;
  return endGameIfFinished(stepBattle(partyState));
};

/**
 * Итог битвы закрывает сам игрок кнопкой «Закрыть»: пока окно открыто, действие не закончено
 * (`state.awaitingBattleClose`), поэтому ход не передаётся. Закрыть может участник битвы,
 * а после конца партии — любой игрок: иначе финальный экран не открывался бы после победного боя.
 *
 * В партии «один человек против ботов» закрывает и единственный аккаунт-человек (все его места —
 * с одним именем): бой двух компьютеров иначе держал бы окно своим таймером, а человек ждал бы
 * чужого клика (просьба владельца).
 */
export const UI_CLOSE_BATTLE = (partyState, action) => {
  const pending = partyState.awaitingBattleClose;
  if (!pending) throw new Error('UI_CLOSE_BATTLE: итог битвы уже закрыт');

  // Партия уже кончилась: окно результата можно закрыть с любого места, иначе финальный экран
  // не дождётся исчезновения карт у смотрящего, который не был участником последнего боя.
  if (partyState.hook !== 'gameEnd') {
    const allowed = [pending.playerId, pending.attackerPlayerId, pending.defenderPlayerId].map(
      String,
    );
    const mine = String(action.playerId);
    const sole = soleHumanPlayerIds(partyState.players);
    if (!allowed.includes(mine) && !sole.includes(mine)) {
      throw new Error('UI_CLOSE_BATTLE: итог битвы закрывает её участник');
    }
  }

  const state = { ...partyState };
  delete state.awaitingBattleClose;
  return state;
};

/**
 * RESIGN доступен в любой фазе любого core-хука: сдаться можно в любой момент.
 * Незакрытые моменты сдавшегося закрываются: бой отменяется (карты в сброс, урона нет),
 * его перемещение и выбор цели снимаются, а если он был активным игроком — ход передаётся дальше.
 */
export const RESIGN = (partyState, action) => {
  const playerId = action.playerId;
  const state = SET_RESIGNED(partyState, { playerId, reason: action.reason ?? null });

  if (isCombatParticipant(state, playerId)) {
    SET_COMBAT(state, { op: 'cancel', playerId });
  }
  if (state.movement != null && String(state.movement.playerId) === String(playerId)) {
    SET_MOVEMENT(state, { op: 'close', playerId });
  }
  if (state.targeting != null && String(state.targeting.playerId) === String(playerId)) {
    SET_TARGETING(state, { op: 'close', playerId });
  }
  // объявленное действие сдавшегося не отменяется бесследно: бой отменён, но действие уже было —
  // оно закрывается и списывается, как любое другое (жизненный цикл действия)
  finishAction(state);

  const actionsLeft = Number(state.turn?.actionsLeft) || 0;
  if (String(state.turn?.playerId) === String(playerId) && actionsLeft > 0) {
    SET_ACTIONS(state, { playerId, delta: -actionsLeft });
  }

  return endGameIfFinished(state);
};

/** Общие moves клиента: UI_OK, UI_BACK, UI_CLOSE_BATTLE и RESIGN — делегируют в phase или в экшен. */
export const commonMoves = {
  UI_OK,
  UI_BACK,
  UI_EFFECT_REVEAL,
  UI_DISCARD_REVEAL,
  UI_EFFECT_CHOICE,
  UI_EFFECT_RESULT,
  UI_BATTLE_REVEAL,
  UI_BATTLE_STEP,
  UI_CLOSE_BATTLE,
  RESIGN,
};

export default commonMoves;
