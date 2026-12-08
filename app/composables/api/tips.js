import { computed } from 'vue';
import { useQuery, useQueryClient } from '#imports';
import { API } from './_map.js';

const TIPS = API.tips;

const tipsOptions = () => ({
  queryKey: [...TIPS.key],
  queryFn: () => $fetch(TIPS.route),
  staleTime: Infinity,
  gcTime: Infinity,
});

export const useTipsQuery = () => useQuery(tipsOptions());

/**
 * Советы лобби с сервера: `{ items: [строка] }`. Список — контент (`server/content/tips`), поэтому
 * клиент его не хранит: только просит и кэширует навсегда.
 */
export const useTips = () => {
  const queryClient = useQueryClient();
  const query = useTipsQuery();
  const tips = computed(() => query.data.value?.items ?? []);

  return {
    tips,
    load: () => queryClient.ensureQueryData(tipsOptions()),
  };
};
