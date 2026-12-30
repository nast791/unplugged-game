import { computed, ref } from 'vue';
import { nodeAllTerrains, nodeTerrains } from '#shared/helpers/placement.js';
import { useTerrains } from '~/composables/api/terrains.js';

export const useBoardHints = ({ statusBadgesOf = null, fighterOf = null } = {}) => {
  const { nameOf } = useTerrains();
  const hoveredFighter = ref(null);
  const hoveredStatus = ref(null);
  const hoveredCell = ref(null);

  const cellTipPartsOf = node => {
    const permanent = new Set(nodeTerrains(node));
    return nodeAllTerrains(node).map(terrain =>
      permanent.has(terrain) ? nameOf(terrain) : `${nameOf(terrain)} (до конца хода)`,
    );
  };

  const fighterTipText = token => {
    const hp = Math.max(0, Number(token.fighter.currentHp ?? 0));
    const maxHp = Math.max(hp, Number(token.fighter.startHp ?? hp));
    const stats = `Здоровье ${hp}/${maxHp} · Удар ${Number(token.fighter.attackRange ?? 1)}`;
    const head = `${token.fighter.name || token.fighter.id}\n${stats} · Шаг ${Number(token.fighter.move ?? 0)}`;
    const statuses = (statusBadgesOf?.(token) ?? []).map(status => status.title);
    return statuses.length ? `${head}\n${statuses.join(', ')}` : head;
  };

  const hoverFighter = token => {
    hoveredFighter.value = token;
  };
  const clearHoveredFighter = () => {
    hoveredFighter.value = null;
  };
  const hoverStatus = badge => {
    hoveredStatus.value = badge;
  };
  const clearHoveredStatus = () => {
    hoveredStatus.value = null;
  };
  const hoverCell = node => {
    hoveredCell.value = node;
  };
  const clearHoveredCell = () => {
    hoveredCell.value = null;
  };

  const tipOf = computed(() => {
    if (hoveredStatus.value) {
      return `${hoveredStatus.value.title}\n${hoveredStatus.value.text}`;
    }
    if (hoveredFighter.value) {
      return fighterTipText(fighterOf?.(hoveredFighter.value) ?? hoveredFighter.value);
    }
    if (hoveredCell.value) return cellTipPartsOf(hoveredCell.value).join(' · ');
    return '';
  });

  return {
    tipOf,
    hoverFighter,
    clearHoveredFighter,
    hoverStatus,
    clearHoveredStatus,
    hoverCell,
    clearHoveredCell,
  };
};
