import { computed, ref } from 'vue';
import { backgrounds, DEFAULT_BACKGROUND_ID } from '../../server/content/backgrounds/index.js';

/**
 * Список фонов для компонентных тестов: та же форма, что собирает `buildBackgrounds`
 * (`server/builders.js`), но без сети — подменой модуля:
 *
 * ```js
 * vi.mock('~/composables/api/backgrounds.js', async () => {
 *   const { useBackgroundsMock } = await import('../../support/backgrounds-mock.js');
 *   return { useBackgrounds: useBackgroundsMock };
 * });
 * ```
 *
 * Список — настоящий контент: тест не придумывает тайтлы и тона и ловит расхождение с
 * `server/content/backgrounds`.
 */
export const backgroundList = () => ({
  default: DEFAULT_BACKGROUND_ID,
  items: Object.values(backgrounds).map(background => ({
    id: background.id,
    title: background.title,
    tone: background.tone,
    url: `/api/content/backgrounds/images/${background.file}`,
  })),
});

export const useBackgroundsMock = () => {
  const data = ref(backgroundList());
  const items = computed(() => data.value.items);
  const defaultId = computed(() => data.value.default);
  const byId = id => items.value.find(entry => entry.id === String(id ?? '')) ?? null;
  return { items, defaultId, byId };
};

export default useBackgroundsMock;
