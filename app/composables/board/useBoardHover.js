import { computed, ref } from 'vue';

export const useBoardHover = ({ board, wrapRef }) => {
  const tipPoint = ref({ x: 0, y: 0 });
  const tipText = computed(() => board.tipOf.value);

  const pointInBoard = event => {
    const rect = wrapRef.value?.getBoundingClientRect?.();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Number(event?.clientX ?? 0) - rect.left,
      y: Number(event?.clientY ?? 0) - rect.top,
    };
  };

  const clearHover = () => {
    board.clearHoveredFighter();
    board.clearHoveredStatus();
  };

  const onObjectHover = event => {
    const data = event?.object?.userData;
    if (!data) return;
    tipPoint.value = pointInBoard(event);
    if (data.kind === 'fighter') {
      board.clearHoveredStatus();
      board.hoverFighter(data.token);
      return;
    }
    if (data.kind !== 'cell') return;
    board.clearHoveredFighter();
    board.clearHoveredStatus();
  };

  const onObjectLeave = event => {
    const data = event?.object?.userData;
    if (data?.kind === 'fighter') board.clearHoveredFighter();
  };

  const onStatusEnter = (badge, event) => {
    tipPoint.value = pointInBoard(event);
    board.hoverStatus(badge);
  };

  const onStatusLeave = () => {
    board.clearHoveredStatus();
  };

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
