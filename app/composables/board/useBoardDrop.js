import { computed } from 'vue';

export const useBoardDrop = ({
  wrapRef,
  groundPoint,
  cells,
  board,
  highlightedCellIds,
  placementCells,
  interactive,
  clearHover,
  onSelectNode,
}) => {
  const allowedDropCells = computed(() => {
    const ids = new Set((highlightedCellIds?.value || []).map(String));
    for (const cell of placementCells?.value || []) {
      if (cell?.occupied !== true) ids.add(String(cell.id));
    }
    return ids;
  });

  const cellAtEvent = event => {
    const rect = wrapRef.value?.getBoundingClientRect?.();
    if (!rect) return null;
    const world = groundPoint({
      x: Number(event?.clientX ?? 0) - rect.left,
      y: Number(event?.clientY ?? 0) - rect.top,
    });
    if (!world) return null;
    let found = null;
    let best = Infinity;
    for (const cell of cells.value) {
      const distance = Math.hypot(world[0] - cell.position[0], world[2] - cell.position[2]);
      if (distance <= cell.hitRadius && distance < best) {
        best = distance;
        found = String(cell.id);
      }
    }
    return found;
  };

  const onDragOver = event => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    clearHover();
    if (!interactive()) return;
    const id = cellAtEvent(event);
    const next = id != null && allowedDropCells.value.has(String(id)) ? id : null;
    if (String(board.dropCellId.value ?? '') !== String(next ?? '')) {
      board.setDropCell(next);
    }
  };

  const onDragLeave = () => {
    board.setDropCell(null);
    clearHover();
  };

  const onDrop = event => {
    event.preventDefault();
    clearHover();
    const id = board.dropCellId.value ?? (interactive() ? cellAtEvent(event) : null);
    board.setDropCell(null);
    if (id == null) return;
    const cell = cells.value.find(entry => String(entry.id) === String(id));
    onSelectNode(cell ? cell.node.id : id);
  };

  return { onDragOver, onDragLeave, onDrop };
};
