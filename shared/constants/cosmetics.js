/**
 * Косметика героя в профиле: выбранные аватар и рубашка карт. Наборы вариантов приходят из пака
 * (`cosmetics`), а профиль хранит только id выбранного варианта для каждого героя.
 */
export const HERO_COSMETIC_DEFAULT = 'default';
export const HERO_COSMETIC_CATEGORIES = ['avatars', 'cardBacks'];

const plainObject = value =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};

export const emptyHeroCosmetics = () =>
  Object.fromEntries(HERO_COSMETIC_CATEGORIES.map(category => [category, {}]));

export const normalizeHeroCosmetics = value => {
  const out = {};
  for (const category of HERO_COSMETIC_CATEGORIES) {
    out[category] = Object.fromEntries(
      Object.entries(plainObject(value?.[category])).map(([heroId, optionId]) => [
        String(heroId),
        String(optionId),
      ]),
    );
  }
  return out;
};

/** Слияние частичной правки профиля с уже выбранной косметикой. */
export const mergeHeroCosmetics = (current, patch) => {
  const next = normalizeHeroCosmetics(current);
  for (const category of HERO_COSMETIC_CATEGORIES) {
    for (const [heroId, optionId] of Object.entries(plainObject(patch?.[category]))) {
      next[category][String(heroId)] = String(optionId);
    }
  }
  return next;
};
