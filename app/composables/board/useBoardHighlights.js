import {
  computed,
  getCurrentInstance,
  isRef,
  onBeforeUnmount,
  ref,
  watch as vueWatch,
} from 'vue';

const read = value => (isRef(value) ? value.value : value);
const idSet = value => computed(() => new Set((read(value) || []).map(id => String(id))));

export const useBoardHighlights = source => {
  const highlightedCells = idSet(source.highlightedCellIds);
  const highlightedFighters = idSet(source.highlightedFighterIds);
  const pickedFighters = idSet(source.pickedFighterIds);
  const highlightsHidden = computed(() => read(source.highlightsHidden) === true);

  const battleMarks = computed(() => {
    const roles = read(source.battleRoles) ?? {};
    return {
      attacker: roles.attackerFighterId == null ? null : String(roles.attackerFighterId),
      defender: roles.defenderFighterId == null ? null : String(roles.defenderFighterId),
    };
  });

  const placementCells = computed(() => {
    const cells = new Map();
    for (const cell of read(source.placementCells) || []) {
      if (cell?.id != null) cells.set(String(cell.id), cell.occupied === true);
    }
    return cells;
  });
  const isBusyCell = node => placementCells.value.get(String(node.id)) === true;

  const movementOpen = computed(() => read(source.movementOpen) === true);
  const standingCellId = computed(() => {
    const id = read(source.selectedFighterId);
    if (id == null) return null;
    for (const player of read(source.players) || []) {
      for (const fighter of player.fighters || []) {
        if (String(fighter.id) !== String(id)) continue;
        return fighter.currentPosition == null ? null : String(fighter.currentPosition);
      }
    }
    return null;
  });

  const activeCells = computed(() => {
    const ids = new Set(highlightedCells.value);
    for (const id of placementCells.value.keys()) ids.add(id);
    if (movementOpen.value && standingCellId.value != null) ids.delete(standingCellId.value);
    return highlightsHidden.value ? new Set() : ids;
  });
  const isActiveCell = node => activeCells.value.has(String(node.id));

  const pulsingCells = computed(() => {
    const ids = new Set();
    for (const id of activeCells.value) {
      if (placementCells.value.get(id) !== true) ids.add(id);
    }
    return ids;
  });
  const isPulsingCell = node => pulsingCells.value.has(String(node.id));

  const dropCellId = ref(null);
  const setDropCell = id => {
    dropCellId.value = id == null ? null : id;
  };
  const isDropCell = node =>
    !highlightsHidden.value &&
    dropCellId.value != null &&
    String(dropCellId.value) === String(node.id);

  const pulseActive = computed(
    () => !highlightsHidden.value && (dropCellId.value != null || pulsingCells.value.size > 0),
  );
  const pulse = ref(0);
  let pulseFrame = null;

  const stopPulse = () => {
    if (pulseFrame == null) return;
    cancelAnimationFrame(pulseFrame);
    pulseFrame = null;
    pulse.value = 0;
  };

  const stepPulse = () => {
    pulse.value = (Math.sin(Date.now() / 240) + 1) / 2;
    pulseFrame = requestAnimationFrame(stepPulse);
  };

  const startPulse = () => {
    if (pulseFrame != null) return;
    pulseFrame = requestAnimationFrame(stepPulse);
  };

  vueWatch(pulseActive, wanted => (wanted ? startPulse() : stopPulse()));
  if (getCurrentInstance()) onBeforeUnmount(stopPulse);

  const fighterRole = token => {
    const id = String(token.fighter.id);
    if (battleMarks.value.attacker === id) return 'attacker';
    if (battleMarks.value.defender === id) return 'defender';
    return null;
  };

  const isSelectedFighter = token =>
    String(read(source.selectedFighterId)) === String(token.fighter.id);

  const pickFighters = computed(() => read(source.pickFighters) === true);
  const pickComplete = computed(() => read(source.pickComplete) === true);

  // Кандидат — боец, которого окно выбора предлагает кликом; его роль на время выбора скрыта.
  // Вращение на ребре видно не всегда: после полного набора остальные кандидаты не вращаются,
  // но роль всё равно скрыта до закрытия окна.
  const isCandidateFighter = token => {
    if (!pickFighters.value) return false;
    const id = String(token.fighter.id);
    return highlightedFighters.value.has(id) || pickedFighters.value.has(id);
  };

  const isSelectableFighter = token => {
    if (!isCandidateFighter(token)) return false;
    if (pickComplete.value) return pickedFighters.value.has(String(token.fighter.id));
    return true;
  };

  const isPickedFighter = token => pickedFighters.value.has(String(token.fighter.id));

  const isHighlightedCell = node => {
    if (highlightsHidden.value) return false;
    if (isDropCell(node) || isPulsingCell(node)) return true;
    return isActiveCell(node) && !isBusyCell(node);
  };

  return {
    isHighlightedCell,
    isActiveCell,
    isPulsingCell,
    isDropCell,
    dropCellId,
    pulse,
    setDropCell,
    fighterRole,
    isSelectedFighter,
    isCandidateFighter,
    isSelectableFighter,
    isPickedFighter,
  };
};
