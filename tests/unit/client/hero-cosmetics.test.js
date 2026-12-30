import { describe, expect, it } from 'vitest';
import {
  applyHeroCosmetics,
  resolveCosmeticOption,
  selectedHeroAvatar,
  selectedHeroCardBack,
} from '../../../app/composables/heroes/useHeroCosmetics.js';

const pack = {
  id: 'anubis',
  hexPortrait: '/default-avatar.webp',
  cardBack: '/default-back.webp',
  cosmetics: {
    avatars: [
      { id: 'default', image: '/default-avatar.webp' },
      { id: 'reward', image: '/reward-avatar.webp' },
    ],
    cardBacks: [
      { id: 'default', image: '/default-back.webp' },
      { id: 'shop', image: '/shop-back.webp' },
    ],
    finishers: [],
  },
  fighters: [{ id: 'anubis', hexPortrait: '/token-avatar.webp', image: '/token-round.webp' }],
};

const profile = {
  heroCosmetics: {
    avatars: { anubis: 'reward' },
    cardBacks: { anubis: 'shop' },
  },
};

describe('выбранная косметика героя', () => {
  it('подставляет выбранные аватар и рубашку, не трогая бойцов-токены', () => {
    const next = applyHeroCosmetics(pack, profile);

    expect(next.hexPortrait).toBe('/reward-avatar.webp');
    expect(next.cardBack).toBe('/shop-back.webp');
    expect(next.fighters).toBe(pack.fighters);
    expect(next.fighters[0].hexPortrait).toBe('/token-avatar.webp');
    expect(next.fighters[0].image).toBe('/token-round.webp');
  });

  it('без выбора и при неизвестном варианте возвращает базовый', () => {
    expect(selectedHeroAvatar(pack, null)).toBe('/default-avatar.webp');
    expect(selectedHeroCardBack(pack, null)).toBe('/default-back.webp');
    expect(selectedHeroAvatar(pack, { heroCosmetics: { avatars: { anubis: 'missing' } } })).toBe(
      '/default-avatar.webp',
    );
    expect(resolveCosmeticOption(pack.cosmetics.avatars, 'missing')?.id).toBe('default');
  });

  it('без списка вариантов падает на прежний аватар пака', () => {
    const oldPack = { ...pack, cosmetics: undefined };
    expect(selectedHeroAvatar(oldPack, profile)).toBe('/default-avatar.webp');
    expect(selectedHeroCardBack(oldPack, profile)).toBe('/default-back.webp');
  });
});
