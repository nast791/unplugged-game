import { computed, onBeforeUnmount, watch } from 'vue';
import { useSettings } from '~/composables/settings/useSettings.js';

/**
 * Пауза после выбора вариантов эффекта: все читают выбор, потом клиент разрешает движку применить
 * правила. Длительность — `ANIMATION_DURATIONS.effectChoicePause` (масштабируется скоростью анимации).
 */
export const useEffectChoicePause = ({ view, finish }) => {
  const { duration } = useSettings();
  const awaiting = computed(() => view?.value?.effect?.awaitingChoice === true);
  let timer = null;

  const clear = () => {
    if (timer != null) clearTimeout(timer);
    timer = null;
  };

  watch(
    awaiting,
    value => {
      clear();
      if (!value || typeof finish !== 'function') return;
      timer = setTimeout(() => {
        timer = null;
        if (awaiting.value) void finish();
      }, duration('effectChoicePause'));
    },
    { immediate: true },
  );

  onBeforeUnmount(clear);

  return awaiting;
};

export default useEffectChoicePause;
