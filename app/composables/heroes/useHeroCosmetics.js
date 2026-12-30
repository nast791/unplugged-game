import { HERO_COSMETIC_DEFAULT } from '#shared/constants/cosmetics.js';
import { useProfile } from '~/composables/profile/useProfile.js';

/** Найти выбранный вариант косметики; при отсутствии — базовый, затем первый доступный. */
export const resolveCosmeticOption = (options, selectedId) => {
  const list = Array.isArray(options) ? options : [];
  const wanted = String(selectedId ?? HERO_COSMETIC_DEFAULT);
  return (
    list.find(option => String(option?.id) === wanted) ??
    list.find(option => String(option?.id) === HERO_COSMETIC_DEFAULT) ??
    list[0] ??
    null
  );
};

const selectedIdOf = (profile, heroId, category) =>
  profile?.heroCosmetics?.[category]?.[String(heroId)] ?? HERO_COSMETIC_DEFAULT;

export const selectedHeroAvatar = (hero, profile) => {
  const option = resolveCosmeticOption(
    hero?.cosmetics?.avatars,
    selectedIdOf(profile, hero?.id, 'avatars'),
  );
  return String(option?.image || hero?.hexPortrait || hero?.portrait || '');
};

export const selectedHeroCardBack = (hero, profile) => {
  const option = resolveCosmeticOption(
    hero?.cosmetics?.cardBacks,
    selectedIdOf(profile, hero?.id, 'cardBacks'),
  );
  return String(option?.image || hero?.cardBack || '');
};

/** Пак с подставленной выбранной косметикой: бойцы внутри пака не меняются. */
export const applyHeroCosmetics = (pack, profile) => {
  if (!pack) return null;
  return {
    ...pack,
    hexPortrait: selectedHeroAvatar(pack, profile),
    cardBack: selectedHeroCardBack(pack, profile),
  };
};

export const useHeroCosmetics = () => {
  const { profile, load, saveHeroCosmetic } = useProfile();
  return {
    profile,
    load,
    selectedId: (heroId, category) => selectedIdOf(profile.value, heroId, category),
    choose: (heroId, category, optionId) => saveHeroCosmetic({ heroId, category, optionId }),
    avatarOf: hero => selectedHeroAvatar(hero, profile.value),
    cardBackOf: hero => selectedHeroCardBack(hero, profile.value),
  };
};

export default useHeroCosmetics;
