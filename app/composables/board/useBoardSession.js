import { computed } from 'vue';
import { useGameSession } from '~/composables/game/useGameSession.js';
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
    framedFighterIds,
    battleRoles,
    placementCells,
    skillWindow,
    expectsFighterPick,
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
    framedFighterIds,
    battleRoles,
    placementCells,
    skillWindow,
    pickFighters: expectsFighterPick,
  };

  const map = useBoardMap(source);
  const highlights = useBoardHighlights(source);
  const hints = useBoardHints();

  return {
    board: { ...map, ...highlights, ...hints },
    phase,
    highlightedCellIds,
    placementCells,
  };
};
