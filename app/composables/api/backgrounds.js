import { computed } from 'vue';
import { useQuery } from '#imports';
import { API } from './_map.js';

const BACKGROUNDS = API.backgrounds;

const backgroundsOptions = () => ({
  queryKey: [...BACKGROUNDS.key],
  queryFn: () => $fetch(BACKGROUNDS.route),
  staleTime: Infinity,
  gcTime: Infinity,
});

export const useBackgroundsQuery = () => useQuery(backgroundsOptions());

/**
 * Фоны экрана партии с сервера: `{ default, items: [{ id, title, tone, url }] }`.
 * Список — контент (`server/content/backgrounds`), поэтому клиент его не хранит: только просит и кэширует
 * навсегда. `url` — кадр (экран и плитка настроек), `tone` — тон для обводок поля.
 */
export const useBackgrounds = () => {
  const query = useBackgroundsQuery();
  const items = computed(() => query.data.value?.items ?? []);
  const defaultId = computed(() => query.data.value?.default ?? null);
  const byId = id => items.value.find(entry => entry.id === String(id ?? '')) ?? null;

  return { items, defaultId, byId };
};
