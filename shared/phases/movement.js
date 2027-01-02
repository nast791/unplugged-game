import { SET_COMBAT } from '#shared/actions/combat.js';
import { SET_MOVEMENT, movementHasDestination } from '#shared/actions/movement.js';
import { advanceCombat, runEffectMoment } from '#shared/cards/run.js';
import { HINTS } from '#shared/constants/hints.js';
import { findOwnedFighter, resolveOkBackControls } from '#shared/helpers/base.js';
import {
  bonusCardIds,
  endGameIfFinished,
  handCardIds,
  isMomentMine,
  movableFighterIds,
  movementDestinations,
  movementOnOccupiedCell,
  movementRejection,
} from '#shared/helpers/turn.js';

const cellIdOf = action => action.cellId ?? action.id;

/**
 * Можно ли закрыть перемещение, не сделав ни шага.
 *
 * Обязательное окно эффекта закрывается не только шагом: если шагать больше некуда — ни у одного
 * бойца из списка нет доступной клетки, — «Закончить эффект» становится доступной. Иначе партия
 * вставала бы намертво: выбор есть, но его нет (решение владельца «нет свободных клеток — свойство
 * не срабатывает»).
 */
const closeWithoutMoves = (partyState, playerId) => {
  const movement = partyState.movement;
  if (movement?.source == null) return false;
  const movable = movableFighterIds(partyState, playerId);
  if (movable.length === 0) return true;
  return !movementHasDestination(partyState, movement, playerId);
};

/** Перемещение от эффекта боя: бой ждёт, пока игрок подвигал бойцов. */
const effectMovement = partyState =>
  partyState.combat?.choice?.effect === 'movement' ? partyState.combat.choice : null;

/** Закрыть перемещение от эффекта: шаг очереди получает итог, а эффект доигрывается дальше. */
const finishEffectMovement = (partyState, action) => {
  let state = SET_MOVEMENT(partyState, {
    op: 'close',
    playerId: action.playerId,
  });

  // перемещение от эффекта боя: шаг очереди боя, дальше бой доигрывает advanceCombat
  if (effectMovement(state)) {
    state = SET_COMBAT(state, { op: 'skip', playerId: action.playerId });
    state = advanceCombat(state);
    return endGameIfFinished(state);
  }

  // перемещение от эффектной карты: продолжаем очередь её шагов
  if (state.effect) {
    state = runEffectMoment(state, 'effect');
    if (!state.targeting && !state.movement) state.effect = null;
  }

  return endGameIfFinished(state);
};

export default {
  name: 'movement',

  hints: {
    moveFighters: {
      active: () => true,
      text: (partyState, playerId, clientContext = {}) => {
        const fromEffect = partyState.movement?.source != null;
        const soleMover = fromEffect && movableFighterIds(partyState, playerId).length === 1;
        return HINTS.movement.moveFighters({
          fromEffect,
          // единственного бойца эффекта движок выбирает сам — подсказка сразу говорит о шагах
          picked: clientContext.selectedFighterId != null || soleMover,
          throughEnemies: partyState.movement?.throughEnemies === true,
        });
      },
    },
  },

  active: (partyState, playerId) => isMomentMine(partyState, playerId, 'movement'),

  ui(partyState, playerId, clientContext = {}, phase) {
    const selectedFighterId = clientContext.selectedFighterId ?? null;
    const fromEffect = partyState.movement?.source != null;
    // усиление картой — только у обычного перемещения, эффект карты усиливать нечем
    const playable =
      !fromEffect && !partyState.movement?.bonusUsed ? bonusCardIds(partyState, playerId) : [];
    // в окне эффекта бойца выбирают кликом по фишке, поэтому свою клетку рамкой не метим;
    // чужого (принудительное перемещение) метим — иначе непонятно, кого вести
    const movable = movableFighterIds(partyState, playerId);
    const markedFighters = fromEffect
      ? movable.filter(
          fighterId => findOwnedFighter(partyState, playerId, fighterId).fighter == null,
        )
      : movable;
    // эффект с единственным бойцом не спрашивает, кого вести: его клетки и фишка подсвечены сразу
    const moverFighterId = fromEffect && movable.length === 1 ? movable[0] : null;
    // единственного бойца эффекта не перебивает чужой клик: ведёт всегда он
    const activeFighterId = moverFighterId ?? selectedFighterId;

    return {
      // бойца выбирают кликом по фишке, и тогда загораются клетки: в окне эффекта своих не метят
      selectFighters: true,
      deck: { clickable: false },
      highlightedCellIds:
        activeFighterId == null
          ? []
          : movementDestinations(partyState, playerId, activeFighterId),
      moverFighterId,
      // кого вообще можно двигать в этом перемещении: у эффекта это список из правила
      highlightedFighterIds: markedFighters,
      playableCardIds: playable,
      disabledCardIds: handCardIds(partyState, playerId).filter(
        cardId => !playable.includes(cardId),
      ),
      controls: fromEffect
        ? {
            // та же общая кнопка, что и в остальных фазах: без ходов — отказ от эффекта
            ok: {
              visible: true,
              enabled:
                !movementOnOccupiedCell(partyState, playerId) &&
                (partyState.movement?.optional === true ||
                  (partyState.movement?.moves?.length ?? 0) > 0 ||
                  closeWithoutMoves(partyState, playerId)),
              label: 'Закончить эффект',
            },
            back: { visible: false, enabled: false, label: null },
          }
        : resolveOkBackControls(phase, partyState, playerId),
    };
  },
  ok: {
    label: 'Закончить действие',
    enabled: (partyState, playerId) => {
      if (!isMomentMine(partyState, playerId, 'movement')) return false;
      // на клетке чужого бойца останавливаться нельзя: сначала шаг на свободную клетку
      if (movementOnOccupiedCell(partyState, playerId)) return false;
      if (partyState.movement?.source == null) return true;
      return (
        partyState.movement?.optional === true ||
        (partyState.movement?.moves?.length ?? 0) > 0 ||
        closeWithoutMoves(partyState, playerId)
      );
    },
    onPress: (partyState, action) =>
      // перемещение открыто эффектом (боя или карты) — закрываем его вместе с эффектом
      partyState.movement?.source != null
        ? finishEffectMovement(partyState, action)
        : SET_MOVEMENT(partyState, { op: 'close', playerId: action.playerId }),
  },

  back: {
    visible: () => false,
    enabled: () => false,
  },

  moves: {
    PICK: (partyState, action) => {
      const playerId = action.playerId;

      if (partyState.movement?.bonusAwaiting === true) {
        throw new Error('PICK: сначала доиграйте карту усиления перемещения');
      }

      if (action.kind === 'cell') {
        const cellId = cellIdOf(action);
        const reason = movementRejection(partyState, playerId, action.fighterId, cellId);
        if (reason) throw new Error(`PICK: ${reason}`);

        const stepped = SET_MOVEMENT(partyState, {
          op: 'step',
          playerId,
          fighterId: action.fighterId,
          cellId,
        });
        // постановка «одним переносом»: окно закрывается само, эффект доигрывает свои шаги
        return stepped.movement?.once === true ? finishEffectMovement(stepped, action) : stepped;
      }

      if (action.kind === 'card') {
        return SET_MOVEMENT(partyState, {
          op: 'bonus',
          playerId,
          cardId: action.id,
          reveal: action.reveal === true,
        });
      }

      throw new Error(
        `PICK: в перемещении доступны клетка и карта усиления (пришло "${action.kind}")`,
      );
    },
  },
};

/*
 Фаза movement: объявленное перемещение и перемещение от эффекта карты.

 1. Активна, пока черновик перемещения открыт и принадлежит игроку.
 2. Обычное перемещение (клик по колоде): радиус = fighter.move + движение от карты усиления,
    отсчёт от origins бойца (запоминается при первом шаге), занятые клетки недоступны, сквозь своих
    проходить можно при rules.canPassThroughTeammates.
 3. Перемещение от эффекта карты: правило задаёт бюджет (budget), список бойцов (fighters) и
    необязательность (optional). Того же бойца можно вести по клеткам, но не дальше бюджета от его
    исходной клетки; враги блокируют путь (это перемещение, а не перенос), если правило не разрешило
    проход сквозь них (throughEnemies), а `damageOnPass` бьёт бойцов противника на клетках маршрута
    шага — в том числе на клетке, занятой врагом («сквозь»: маршрут идёт по ней, остановиться на ней
    по-прежнему нельзя). Рамкой подсвечены только чужие бойцы из списка: своего выбирают кликом по фишке
    (и тогда загораются клетки), кнопка называется «Закончить эффект», усиления картой нет.
 4. Клик по подсвеченной клетке — шаг (SET_MOVEMENT step → SET_FIGHTER_CELL). Клик по недоступной клетке
    отклоняется с причиной.
 5. Одно усиление за обычное действие: клик по карте с bonus (playableCardIds) уводит её в сброс и
    добавляет bonus всему действию — дальше карты недоступны (bonusUsed).
 6. «Закончить действие» закрывает обычное перемещение; «Закончить эффект» закрывает перемещение от
    эффекта: шаг очереди боя получает итог (applied, если хоть кого-то подвинули, иначе declined),
    бой доигрывается дальше (advanceCombat), затем проверяется победа.
 7. Пока перемещение открыто, другие игроки находятся в фазе waiting и видят только позиции бойцов
    на момент начала перемещения (маскирование в проекции).
 */
