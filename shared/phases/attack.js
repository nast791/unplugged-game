import { SET_COMBAT } from '#shared/actions/combat.js';
import { HINTS } from '#shared/constants/hints.js';
import { playerLabel } from '#shared/helpers/base.js';
import { attackCandidates, attackTargets } from '#shared/helpers/combat.js';
import { handCardIds, isMomentMine } from '#shared/helpers/turn.js';

const playerName = (partyState, playerId) => playerLabel(partyState, playerId);

/** Кого подсвечиваем (кликабельные кандидаты) и кого выделяем рамкой на текущей стадии боя. */
const stageFighters = (partyState, playerId, combat) => {
  if (!combat) return { highlighted: [], framed: [] };

  if (combat.stage === 'attacker') {
    const candidates = attackCandidates(partyState, playerId, combat.attackCard).map(
      entry => entry.fighterId,
    );
    return { highlighted: candidates, framed: candidates };
  }

  // на защите кликать по бойцам уже нечего: рамкой отмечаем того, кого бьют
  if (combat.stage === 'defense') {
    return {
      highlighted: [],
      framed: combat.targetFighterId == null ? [] : [String(combat.targetFighterId)],
    };
  }

  const framed = combat.attackerFighterId == null ? [] : [String(combat.attackerFighterId)];
  const highlighted =
    combat.stage === 'target'
      ? attackTargets(partyState, playerId, combat.attackerFighterId).map(entry => entry.fighterId)
      : [];

  return { highlighted, framed };
};

export default {
  name: 'attack',

  hints: {
    pickAttacker: {
      active: partyState => partyState.combat?.stage === 'attacker',
      text: HINTS.attack.pickAttacker,
    },
    pickTarget: {
      active: partyState => partyState.combat?.stage === 'target',
      text: HINTS.attack.pickTarget,
    },
    waitingDefense: {
      active: partyState => partyState.combat?.stage === 'defense',
      text: partyState =>
        HINTS.attack.waitingDefense({
          name: playerName(partyState, partyState.combat?.defenderPlayerId),
        }),
    },
  },

  active: (partyState, playerId) =>
    isMomentMine(partyState, playerId, 'combat') &&
    String(partyState.combat?.attackerPlayerId) === String(playerId) &&
    // паузы эффектов (выбор карты, варианта, цели, перемещение) ведут defense или movement
    !partyState.combat?.choice &&
    !partyState.targeting &&
    !partyState.movement,

  ui(partyState, playerId) {
    const { highlighted, framed } = stageFighters(partyState, playerId, partyState.combat);
    const stage = partyState.combat?.stage;

    return {
      deck: { clickable: false },
      highlightedCellIds: [],
      highlightedFighterIds: highlighted,
      framedFighterIds: framed,
      // клик по бойцу решает только до выбора цели: на защите он уже ничего не меняет
      pickFighters: stage === 'attacker' || stage === 'target',
      playableCardIds: [],
      disabledCardIds: handCardIds(partyState, playerId),
      controls: {
        ok: { visible: false, enabled: false, label: null },
        back: { visible: false, enabled: false, label: null },
      },
    };
  },

  moves: {
    PICK: (partyState, action) => {
      if (action.kind !== 'fighter') {
        throw new Error(`PICK: в бою доступен клик по бойцу (пришло "${action.kind}")`);
      }

      const stage = partyState.combat?.stage;
      if (stage === 'attacker') {
        return SET_COMBAT(partyState, { op: 'attacker', fighterId: action.id });
      }
      if (stage === 'target') {
        return SET_COMBAT(partyState, { op: 'target', fighterId: action.id });
      }
      // единственную цель движок выбирает сам: клик по ней уже после выбора — не ошибка
      if (stage === 'defense' && String(partyState.combat?.targetFighterId) === String(action.id)) {
        return partyState;
      }

      throw new Error(`PICK: сейчас выбирать некого (stage "${stage ?? '—'}")`);
    },
  },
};

/*
 Фаза attack: объявление атаки и ожидание защиты (сторона атакующего).

 1. Начинается в фазе choose: клик по карте attack|hybrid, которой хоть кто-то из своих бойцов
    достаёт врага. **Карта остаётся в руке, пока выбирают атакующего и цель**; на защите уходит в
    закрытую (в сброс попадёт при закрытии боя), −1 действие.
 2. Если карта привязана к бойцу (card.fighter) или кандидат один — атакующий выбран сразу,
    stage = 'target'. Если кандидатов несколько — stage = 'attacker': они подсвечены, выбор кликом
    (у выбранного красная рамка).
 3. На stage = 'target' подсвечены враги в радиусе attackRange выбранного бойца; клик по врагу
    фиксирует цель и защитника, stage = 'defense'.
 4. На stage = 'defense' ход атакующего заморожен: подсказка «Ожидание защиты игрока <имя>»,
    кнопок нет, карты руки недоступны. Защита, вскрытие карт, числа и урон — следующий этап.
 5. Активна только для атакующего: у защитника своя фаза на следующем этапе, остальные — в waiting.
 */
