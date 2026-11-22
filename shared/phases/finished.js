import { HINTS } from '#shared/constants/hints.js';
import { findPlayer, playerLabel } from '#shared/helpers/base.js';
import { matchResults } from '#shared/helpers/results.js';
import { handCardIds } from '#shared/helpers/turn.js';

/** Имя победителя; null — если победитель почему-то не записан. */
const winnerName = partyState => {
  const winnerId = partyState.winner ?? null;
  if (winnerId == null) return null;
  return playerLabel(partyState, winnerId);
};

const resultsOf = partyState => {
  const results = matchResults(partyState);
  return {
    ...results,
    winnerName: winnerName(partyState),
    players: results.players.map(entry => {
      const player = findPlayer(partyState, entry.playerId);
      return {
        ...entry,
        id: entry.playerId,
        name: playerLabel(partyState, entry.playerId),
        fighters: (player?.fighters ?? []).map(fighter => ({
          id: String(fighter.id),
          name: fighter.name ?? String(fighter.id),
          type: fighter.type,
          hp: Number(fighter.currentHp) || 0,
          maxHp: Number.isFinite(Number(fighter.startHp)) ? Number(fighter.startHp) : null,
        })),
      };
    }),
  };
};

export default {
  name: 'finished',

  hints: {
    finished: {
      active: () => true,
      text: partyState => HINTS.finished.finished({ name: winnerName(partyState) }),
    },
  },

  active: () => true,

  ui(partyState, playerId) {
    return {
      deck: { clickable: false },
      highlightedCellIds: [],
      highlightedFighterIds: [],
      framedFighterIds: [],
      playableCardIds: [],
      disabledCardIds: handCardIds(partyState, playerId),
      results: resultsOf(partyState),
      controls: {
        ok: { visible: false, enabled: false, label: null },
        back: { visible: false, enabled: false, label: null },
      },
    };
  },
};

/*
 Фаза finished: экран итогов партии.

 1. Активна для всех и всегда: ходов у неё нет, поэтому core отклонит любой клик (а в gameEnd
    действие отклоняет ещё и publicApi — «партия завершена»).
 2. Подсказка сверху: «Партия завершена: победа — <имя>».
 3. ui.results отдаёт итоги для экрана: победитель и его имя, номер раунда и хода, порядок выбывания,
    а по каждому игроку — герой, здоровье, счётчики (`shared/helpers/results.js: matchResults`),
    сдался ли он и что осталось от его бойцов (hp и максимум). Остальное клиент берёт из view.
 */
