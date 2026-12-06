<template>
  <AModal
    name="defeat"
    :open="props.open"
    :title="HINTS.results.defeat()"
    :close-btn="false"
    :close-on-overlay="false"
    :close-on-escape="false"
    :ui="{ modal_content: 'w-520' }"
  >
    <div class="flex flex-col items-center gap-12">
      <p v-if="props.timeout" class="text-16 text-dim" data-defeat-timeout>
        {{ HINTS.results.timeout() }}
      </p>

      <p v-if="props.finished" class="text-16" data-defeat-winner>
        {{ winnerText }}
      </p>

      <HeroFrame v-if="avatar" :src="avatar.src" :name="avatar.name" />
    </div>

    <MatchStats :results="props.results" :ids="props.ids" />

    <template #footer>
      <AButton v-if="props.canWatch" variant="primary" data-defeat-watch @click="emit('watch')">
        {{ HINTS.results.watch() }}
      </AButton>

      <AButton
        :variant="props.canWatch ? 'secondary' : 'primary'"
        data-defeat-leave
        @click="emit('leave')"
      >
        {{ HINTS.results.leave() }}
      </AButton>
    </template>
  </AModal>
</template>

<script setup>
import AModal from '~/components/atoms/AModal.vue';
import AButton from '~/components/atoms/AButton.vue';
import HeroFrame from '~/components/molecules/game/finish/HeroFrame.vue';
import MatchStats from '~/components/molecules/game/finish/MatchStats.vue';
import { HINTS } from '#shared/constants/hints.js';
import { useHeroArt } from '~/composables/api/heroes.js';
import { ownerLabelOf } from '~/composables/game/useGameOver.js';

/**
 * Окно поражения — единственное, что нельзя закрыть мимо кнопок: оно говорит игроку, что партия за
 * него кончилась, и предлагает досмотреть её или уйти (`app/composables/game/useGameOver.js`).
 *
 * Два вида: партия идёт (`canWatch`) — вкладки моих героев и две кнопки; партия кончилась
 * (`finished`) — добавляется строка о победителе и общая вкладка, кнопка одна.
 */
const props = defineProps({
  open: { type: Boolean, default: false },
  results: { type: Object, default: null },
  ids: { type: Array, default: () => [] },
  hero: { type: Object, default: null },
  winner: { type: Object, default: null },
  timeout: { type: Boolean, default: false },
  finished: { type: Boolean, default: false },
  canWatch: { type: Boolean, default: false },
});

const emit = defineEmits(['watch', 'leave']);

const { nameOf, imageOf, artOf } = useHeroArt();

const heroNameOf = entry => entry?.heroName ?? nameOf(entry?.heroId) ?? String(entry?.heroId ?? '');

const winnerText = computed(() => {
  const winner = props.winner;
  if (!winner) return '';
  return HINTS.results.winner({
    hero: heroNameOf(winner),
    owner: ownerLabelOf(winner),
  });
});

const avatar = computed(() => {
  const hero = props.hero;
  if (!hero) return null;
  return {
    src: artOf(hero.heroId, 'defeat') ?? hero.image ?? imageOf(hero.heroId) ?? '',
    name: hero.name ?? nameOf(hero.heroId) ?? '',
  };
});
</script>
