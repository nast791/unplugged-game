import {
  computed,
  getCurrentInstance,
  isRef,
  onBeforeUnmount,
  ref,
  watch as vueWatch,
} from 'vue';
import { HIGHLIGHTS } from '~/constants/board.js';

const read = value => (isRef(value) ? value.value : value);
const idSet = value => computed(() => new Set((read(value) || []).map(id => String(id))));

export const useBoardHighlights = source => {
  const highlightedCells = idSet(source.highlightedCellIds);
  const highlightedFighters = idSet(source.highlightedFighterIds);
  const framedFighters = idSet(source.framedFighterIds);
  const pickedFighters = idSet(source.pickedFighterIds);

  const battleMarks = computed(() => {
    const roles = read(source.battleRoles) ?? {};
    return {
      attacker: roles.attackerFighterId == null ? null : String(roles.attackerFighterId),
      defender: roles.defenderFighterId == null ? null : String(roles.defenderFighterId),
    };
  });

  const skillWindow = computed(() => read(source.skillWindow) === true);
  const phaseHighlight = () => HIGHLIGHTS[String(read(source.phase) ?? '')] ?? null;
  const effectPick = computed(
    () => skillWindow.value || (read(source.pickFighters) === true && !phaseHighlight()),
  );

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
    return ids;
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
    dropCellId.value != null && String(dropCellId.value) === String(node.id);

  const pulseActive = computed(() => dropCellId.value != null || pulsingCells.value.size > 0);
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

  const fighterStateOf = token => {
    const id = String(token.fighter.id);
    const attacker = battleMarks.value.attacker === id;
    const defender = battleMarks.value.defender === id;
    const picked = pickedFighters.value.has(id);
    const selected = String(read(source.selectedFighterId)) === id;
    return {
      attacker,
      defender,
      effect:
        effectPick.value && (highlightedFighters.value.has(id) || pickedFighters.value.has(id)),
      effectSelected: effectPick.value && picked,
      selected,
      framed: framedFighters.value.has(id),
      highlighted:
        !movementOpen.value &&
        !attacker &&
        !defender &&
        !skillWindow.value &&
        highlightedFighters.value.has(id),
      picked,
    };
  };

  const fighterHighlightColor = token => {
    const state = fighterStateOf(token);
    if (state.effectSelected) return HIGHLIGHTS.attack.solid;
    if (state.effect) return HIGHLIGHTS.effect.solid;
    if (state.attacker) return HIGHLIGHTS.attack.solid;
    if (state.defender) return HIGHLIGHTS.defense.solid;
    if (state.selected) return HIGHLIGHTS.attack.solid;
    if (!(state.framed || state.highlighted || state.picked)) return null;
    return phaseHighlight()?.solid ?? null;
  };

  const isHighlightedCell = node => {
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
    fighterHighlightColor,
  };
};
