import { computed, toValue } from 'vue';
import { useQuery } from '#imports';
import { API } from './_map.js';

const PROFILE_ACHIEVEMENTS = API.profileAchievements;

// Достижения игрока: фильтр уходит на сервер, у каждого фильтра свой кэш.
export const useProfileAchievements = filter => {
  const current = () => String(toValue(filter) ?? 'all');
  return useQuery({
    queryKey: computed(() => [...PROFILE_ACHIEVEMENTS.key, current()]),
    queryFn: () =>
      $fetch(PROFILE_ACHIEVEMENTS.route, {
        query: { filter: current() },
      }),
    staleTime: 0,
  });
};
