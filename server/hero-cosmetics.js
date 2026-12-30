import { HERO_COSMETIC_CATEGORIES } from '#shared/constants/cosmetics.js';
import { heroCosmeticOptions } from './builders.js';
import { heroes } from './content/index.js';

/** Проверка выбранной косметики по вариантам пака: неизвестные раздел, герой и вариант отклоняются. */
export const validateHeroCosmetics = value => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('настройки героев должны быть объектом');
  }
  const out = {};
  for (const [category, byHero] of Object.entries(value)) {
    if (!HERO_COSMETIC_CATEGORIES.includes(category)) {
      throw new Error(`неизвестный раздел настроек героя: ${category}`);
    }
    if (!byHero || typeof byHero !== 'object' || Array.isArray(byHero)) {
      throw new Error(`раздел "${category}" должен быть объектом`);
    }
    const next = {};
    for (const [heroId, optionId] of Object.entries(byHero)) {
      const pack = heroes[String(heroId)];
      if (!pack) throw new Error(`неизвестный герой "${heroId}"`);
      const options = heroCosmeticOptions(pack)[category] ?? [];
      if (typeof optionId !== 'string' || !options.some(option => option.id === optionId)) {
        throw new Error(`герой "${heroId}": неизвестный вариант "${String(optionId)}"`);
      }
      next[String(heroId)] = optionId;
    }
    out[category] = next;
  }
  return out;
};

export default validateHeroCosmetics;
