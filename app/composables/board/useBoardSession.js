import { computed } from 'vue';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { effectRevealShown } from '~/composables/game/useEffectReveal.js';
import { useBoardHighlights } from '~/composables/board/useBoardHighlights.js';
import { useBoardHints } from '~/composables/board/useBoardHints.js';
import { useBoardMap } from '~/composables/board/useBoardMap.js';

export const useBoardSession = () => {
  const {
    view,
    you,
    phase,
    players,
    movement,
    selectedFighterId,
    highlightedCellIds,
    highlightedFighterIds,
    pickedFighterIds,
    pickComplete,
    framedFighterIds,
    battleRoles,
    placementCells,
    skillWindow,
    expectsFighterPick,
    movementReplay,
    stepStatusReveal,
  } = useGameSession();

  const source = {
    map: computed(() => view.value?.map ?? null),
    players,
    viewerId: you,
    phase,
    movingFighterIds: computed(() =>
      (movement?.value?.moves || []).map(move => String(move.fighterId)),
    ),
    movementOpen: computed(() => movement?.value != null),
    selectedFighterId,
    highlightedCellIds,
    highlightedFighterIds,
    pickedFighterIds,
    pickComplete,
    framedFighterIds,
    battleRoles,
    placementCells,
    skillWindow,
    pickFighters: expectsFighterPick,
    highlightsHidden: effectRevealShown(),
  };

  const map = useBoardMap(source);
  const highlights = useBoardHighlights(source);
  const hints = useBoardHints({
    statusBadgesOf: map.fighterStatusBadges,
    fighterOf: token =>
      map.placedFighters.value.find(
        entry =>
          String(entry.fighter.id) === String(token?.fighter?.id) &&
          String(entry.playerId) === String(token?.playerId),
      ) ?? token,
  });

  return {
    board: {
      ...map,
      ...highlights,
      ...hints,
      viewerId: you,
      movementReplay,
      stepStatusReveal,
    },
    phase,
    highlightedCellIds,
    placementCells,
  };
};
