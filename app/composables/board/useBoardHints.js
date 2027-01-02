import { computed, ref } from 'vue';

export const useBoardHints = ({ statusBadgesOf = null, fighterOf = null } = {}) => {
  const hoveredFighter = ref(null);
  const hoveredStatus = ref(null);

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

  const tipOf = computed(() => {
    if (hoveredStatus.value) {
      return `${hoveredStatus.value.title}\n${hoveredStatus.value.text}`;
    }
    if (hoveredFighter.value) {
      return fighterTipText(fighterOf?.(hoveredFighter.value) ?? hoveredFighter.value);
    }
    return '';
  });

  return {
    tipOf,
    hoverFighter,
    clearHoveredFighter,
    hoverStatus,
    clearHoveredStatus,
  };
};
