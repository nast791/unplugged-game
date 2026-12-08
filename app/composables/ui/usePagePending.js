import { computed, onScopeDispose, watchEffect } from 'vue';
import { resolveValue } from '~/composables/ui/useReactiveOptions.js';

const STATE_KEY = 'ui:pagePending';

const pendingState = () => useState(STATE_KEY, () => ({}));

/**
 * Страница объявляет, что ей ещё грузиться (`source` — флаг, `ref` или геттер); каркас по этой карте
 * рисует `ALoader` (`layouts/default.vue`). Запись снимается со scope компонента: иначе флаг залипнет
 * после ухода со страницы.
 */
export const usePagePending = (name, source) => {
  const pending = pendingState();
  const key = String(name);
  let written = null;

  watchEffect(() => {
    const value = Boolean(resolveValue(source));
    if (written === value) return;
    written = value;
    pending.value = { ...pending.value, [key]: value };
  });

  onScopeDispose(() => {
    const next = { ...pending.value };
    delete next[key];
    pending.value = next;
  });
};

export const usePagesPending = () => {
  const pending = pendingState();
  return computed(() => Object.values(pending.value).some(Boolean));
};
