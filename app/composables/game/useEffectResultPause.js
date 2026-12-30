import { computed, onBeforeUnmount, watch } from 'vue';
import { useSettings } from '~/composables/settings/useSettings.js';

/**
 * Пауза после показа урона эффекта: все читают строку, потом клиент продолжает очередь шагов.
 * Длительность — `ANIMATION_DURATIONS.effectResultPause` (масштабируется скоростью анимации).
 */
export const useEffectResultPause = ({ view, finish }) => {
  const { duration } = useSettings();
  const awaiting = computed(() => view?.value?.effect?.awaitingResult === true);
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
      }, duration('effectResultPause'));
    },
    { immediate: true },
  );

  onBeforeUnmount(clear);

  return awaiting;
};

export default useEffectResultPause;
