import { useQuery, useQueryClient } from '#imports';
import { API } from './_map.js';

const SEASON = API.season;

const seasonOptions = () => ({
  queryKey: [...SEASON.key],
  queryFn: () => $fetch(SEASON.route),
  staleTime: Infinity,
  gcTime: Infinity,
});

export const useSeasonQuery = () => useQuery(seasonOptions());

/**
 * Текущий сезон с сервера: `{ number, name, description }`. Номер и название собираются в подпись под
 * меню, описание пока не выводится — сезонного экрана ещё нет.
 */
export const useSeason = () => {
  const queryClient = useQueryClient();
  const query = useSeasonQuery();

  const label = computed(() => {
    const value = query.data.value;
    if (!value) return '';
    return [`Сезон ${value.number}`, value.name].filter(Boolean).join(' · ');
  });

  return {
    season: computed(() => query.data.value ?? null),
    label,
    load: () => queryClient.ensureQueryData(seasonOptions()),
  };
};
