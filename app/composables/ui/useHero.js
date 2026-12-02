import { computed, toValue } from 'vue';
import { useInitials } from '~/composables/ui/useInitials.js';

export const useHero = source => {
  const hero = computed(() => toValue(source) ?? null);
  const name = computed(() => String(hero.value?.name ?? ''));
  const portrait = computed(() => String(hero.value?.portrait || hero.value?.image || ''));
  const heroPortrait = computed(() => String(hero.value?.heroPortrait || portrait.value));
  const hexPortrait = computed(() => String(hero.value?.hexPortrait || portrait.value));
  const initials = useInitials(name);
  const locked = computed(() => hero.value?.locked === true);

  return { hero, name, portrait, heroPortrait, hexPortrait, initials, locked };
};

export default useHero;
