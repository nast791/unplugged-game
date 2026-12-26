import { computed, watchEffect } from 'vue';
import { useBackgrounds } from '~/composables/api/backgrounds.js';
import { screenTone } from '~/composables/board/useBoardGeometry.js';
import { useSettings } from '~/composables/ui/useSettings.js';

/**
 * Фон экрана партии: выбранный игроком (настройка хранит id) или фон по умолчанию из контента.
 * Экран берёт `url`, плитки настроек — `thumb`, а тон уходит в `screenTone`, по нему красятся обводки
 * поля. Пока список фонов не пришёл, выбранного нет и экран показывает подложку `bg-table`.
 */
export const useScreenBackground = () => {
  const { settings, setBackground } = useSettings();
  const { items, defaultId, byId } = useBackgrounds();

  const background = computed(() => {
    const chosen = byId(settings.value?.background);
    if (chosen) return chosen;
    return items.value.find(entry => entry.id === defaultId.value) ?? items.value[0] ?? null;
  });

  // тон в общий ref: доска читает его без запроса контента и перекрашивает обводки на лету
  watchEffect(() => {
    if (background.value?.tone) screenTone.value = background.value.tone;
  });

  return { background, items, setBackground };
};
