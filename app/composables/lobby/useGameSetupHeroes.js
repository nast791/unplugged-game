import { toValue } from 'vue';
import { useHeroPacks } from '~/composables/api/heroes.js';

export const useGameSetupHeroes = ({ heroes, slots }) => {
  const { heroPack } = useHeroPacks();

  const heroList = () => toValue(heroes) ?? [];
  const slotList = () => toValue(slots) ?? [];

  const currentHero = id => heroList().find(hero => hero.id === id) ?? null;
  const heroArt = id => heroPack(id)?.hexPortrait || heroPack(id)?.portrait || '';
  const heroInitial = id => String(currentHero(id)?.name ?? '').trim().slice(0, 1).toUpperCase();
  const healthOf = id => currentHero(id)?.health ?? null;

  const usedElsewhere = index =>
    slotList().filter((_, i) => i !== index).map(slot => slot.heroId);

  const heroOptions = index =>
    heroList().map(hero => ({
      value: hero.id,
      label: hero.name,
      disabled: usedElsewhere(index).includes(hero.id),
    }));

  const teamOf = index => (index < 2 ? 1 : 2);

  const teamColorOf = index => {
    const team = teamOf(index);
    const first = slotList()[(team - 1) * 2];
    return (
      currentHero(first?.heroId)?.color ||
      (team === 1 ? 'var(--color-info)' : 'var(--color-pink)')
    );
  };

  return { currentHero, heroArt, heroInitial, healthOf, heroOptions, teamOf, teamColorOf };
};
