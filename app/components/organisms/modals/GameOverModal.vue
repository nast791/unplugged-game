<template>
  <AModal
    name="gameover"
    :open="props.open"
    :title="title"
    :close-btn="false"
    :close-on-overlay="false"
    :close-on-escape="false"
    :ui="{ modal_content: 'w-760 max-w-[92dvw] max-h-[92dvh]' }"
  >
    <div class="flex flex-col items-center gap-12">
      <HeroFrame v-if="avatar" :src="avatar.src" :name="avatar.name" />
    </div>

    <MatchStats :results="props.results" :ids="props.ids" />

    <template #footer>
      <AButton variant="primary" data-gameover-leave @click="emit('leave')">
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

const props = defineProps({
  open: { type: Boolean, default: false },
  results: { type: Object, default: null },
  ids: { type: Array, default: () => [] },
  winner: { type: Object, default: null },
});

const emit = defineEmits(['leave']);

const { nameOf, imageOf, artOf } = useHeroArt();

const heroNameOf = entry => entry?.heroName ?? nameOf(entry?.heroId) ?? String(entry?.heroId ?? '');

const title = computed(() => {
  const winner = props.winner;
  if (!winner) return HINTS.finished.finished({ name: null });
  if (winner.isMine) return HINTS.results.victory();
  return HINTS.results.winnerLoud({
    hero: heroNameOf(winner),
    owner: ownerLabelOf(winner),
  });
});

const avatar = computed(() => {
  const winner = props.winner;
  if (!winner) return null;
  return {
    src: artOf(winner.heroId, 'victory') ?? winner.portrait ?? imageOf(winner.heroId) ?? '',
    name: heroNameOf(winner),
  };
});
</script>
