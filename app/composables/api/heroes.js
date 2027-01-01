import { API } from './_map.js';
import { applyHeroCosmetics } from '~/composables/heroes/useHeroCosmetics.js';
import { useProfile } from '~/composables/profile/useProfile.js';

const PACKS = API.heroPacks;

const packsOptions = () => ({
  queryKey: [...PACKS.key],
  queryFn: () => $fetch(PACKS.route),
  staleTime: Infinity,
  gcTime: Infinity,
});

export const useHeroPacksQuery = () => useQuery(packsOptions());

export const useHeroPacks = () => {
  const queryClient = useQueryClient();
  const packs = useHeroPacksQuery();
  const { profile } = useProfile();
  const load = () => queryClient.ensureQueryData(packsOptions());
  const heroPack = id => {
    const pack = packs.data.value?.[String(id ?? '')] ?? null;
    return pack ? applyHeroCosmetics(pack, profile.value) : null;
  };

  return { packs, load, heroPack };
};

/**
 * Имя и арт героя по id пака — для окон итогов: там герой часто известен только по `heroId`
 * (место выбыло сдачей, и бойцов в состоянии уже нет), а пак отдаёт и имя, и картинку.
 * `artOf(id, 'defeat' | 'victory')` берёт кадр настроения из пака, а пока файлов нет — портрет героя.
 */
export const useHeroArt = () => {
  const { heroPack } = useHeroPacks();

  const packOf = id => heroPack(id);
  const heroOf = id =>
    (packOf(id)?.fighters ?? []).find(fighter => fighter.type === 'hero') ?? null;

  const nameOf = id => heroOf(id)?.name ?? packOf(id)?.name ?? null;
  const genderOf = id => heroOf(id)?.gender ?? null;
  const imageOf = id => heroOf(id)?.image ?? packOf(id)?.portrait ?? null;
  /** Кадр настроения из пака; null — файла нет, окно показывает обычный портрет героя. */
  const artOf = (id, mood) =>
    (mood === 'defeat' ? packOf(id)?.art?.defeat : packOf(id)?.art?.victory) ?? null;

  return { nameOf, genderOf, imageOf, artOf };
};

export const useHeroQuery = id =>
  useQuery({
    queryKey: computed(() => [...API.hero.key, String(toValue(id) ?? '')]),
    queryFn: () => $fetch(API.hero.route(toValue(id))),
    enabled: computed(() => Boolean(toValue(id))),
    staleTime: Infinity,
    gcTime: Infinity,
  });
