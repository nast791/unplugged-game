import { SET_CARDS } from '#shared/actions/cards.js';
import { HINTS } from '#shared/constants/hints.js';
import {
  handCardIds,
  handLimitBaseFor,
  handLimitFor,
  hasActions,
  hasMoment,
  isActivePlayer,
  isHandOverLimit,
  mustDiscardCount,
} from '#shared/helpers/turn.js';

export default {
  name: 'handLimit',

  hints: {
    discardCards: {
      active: () => true,
      text: (partyState, playerId) =>
        HINTS.handLimit.discardCards({
          limit: handLimitFor(partyState, playerId),
          count: mustDiscardCount(partyState, playerId),
          base: handLimitBaseFor(partyState, playerId),
        }),
    },
  },

  active: (partyState, playerId) =>
    isActivePlayer(partyState, playerId) &&
    !hasActions(partyState) &&
    !hasMoment(partyState) &&
    isHandOverLimit(partyState, playerId),

  ui(partyState, playerId) {
    return {
      deck: { clickable: false },
      highlightedCellIds: [],
      highlightedFighterIds: [],
      playableCardIds: handCardIds(partyState, playerId),
      disabledCardIds: [],
      mustDiscard: mustDiscardCount(partyState, playerId),
      controls: {
        ok: { visible: false, enabled: false, label: null },
        back: { visible: false, enabled: false, label: null },
      },
    };
  },

  moves: {
    PICK: (partyState, action) => {
      if (action.kind !== 'card') {
        throw new Error(`PICK: при сбросе руки доступен клик по карте (пришло "${action.kind}")`);
      }
      return SET_CARDS(partyState, {
        playerId: action.playerId,
        op: 'discard',
        cardIds: [action.id],
      });
    },
  },
};

/*
 Фаза handLimit: сброс руки в конце хода.

 1. Активна, когда ход мой, действий не осталось, ни один момент (перемещение, бой, выбор цели) не в работе
    и карт в руке больше базового лимита героя (`player.limitHand`). Стоит первой в hook.phases и перебивает choose.
 2. Подсказка сверху показывает, сколько карт осталось сбросить.
 3. Клиент открывает окно руки (`HandWindow` по `ui.phase === 'handLimit'`) и даёт выбрать сразу
    столько карт, сколько лишних (`ui.mustDiscard`), затем подтвердить сброс. Клики по картам на
    экране в это время блокирует `isCardPlayable` (фаза `handLimitPick`), а окно отправляет `PICK`
    по каждой выбранной карте после нажатия «Подтвердить».
 4. Как только рука влезает в лимит, фаза становится неактивной, turn.body отдаёт ход дальше, и хук
    переходит в turnEnd.
 */
