import { computed, ref, watch } from 'vue';

export const useBoardHover = ({ board, wrapRef, landHints }) => {
  const tipPoint = ref({ x: 0, y: 0 });
  const tipText = computed(() => board.tipOf.value);
  const occupiedCellIds = computed(
    () =>
      new Set(
        board.placedFighters.value
          .map(token => String(token.fighter.currentPosition))
          .filter(id => id !== 'null'),
      ),
  );

  const pointInBoard = event => {
    const rect = wrapRef.value?.getBoundingClientRect?.();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Number(event?.clientX ?? 0) - rect.left,
      y: Number(event?.clientY ?? 0) - rect.top,
    };
  };

  const clearHover = () => {
    board.clearHoveredCell();
    board.clearHoveredFighter();
    board.clearHoveredStatus();
  };

  const onObjectHover = event => {
    const data = event?.object?.userData;
    if (!data) return;
    tipPoint.value = pointInBoard(event);
    if (data.kind === 'fighter') {
      board.clearHoveredCell();
      board.clearHoveredStatus();
      board.hoverFighter(data.token);
      return;
    }
    if (data.kind !== 'cell') return;
    board.clearHoveredFighter();
    board.clearHoveredStatus();
    if (!landHints.value || occupiedCellIds.value.has(String(data.node.id))) {
      board.clearHoveredCell();
      return;
    }
    board.hoverCell(data.node);
  };

  const onObjectLeave = event => {
    const data = event?.object?.userData;
    if (data?.kind === 'fighter') board.clearHoveredFighter();
    else if (data?.kind === 'cell') board.clearHoveredCell();
  };

  const onStatusEnter = (badge, event) => {
    tipPoint.value = pointInBoard(event);
    board.hoverStatus(badge);
  };

  const onStatusLeave = () => {
    board.clearHoveredStatus();
  };

  watch(landHints, enabled => {
    if (!enabled) board.clearHoveredCell();
  });

  return {
    tipPoint,
    tipText,
    clearHover,
    onObjectHover,
    onObjectLeave,
    onStatusEnter,
    onStatusLeave,
  };
};
