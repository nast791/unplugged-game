<template>
  <AModal
    name="results"
    :open="props.open"
    :title="title"
    :close-btn="false"
    :close-on-overlay="false"
    :close-on-escape="false"
    :ui="{ modal_content: 'w-760 max-w-[92dvw] max-h-[92dvh]' }"
  >
    <div class="flex flex-col items-center gap-12">
      <p v-if="showTimeout" class="text-16 text-dim" data-results-timeout>
        {{ HINTS.results.timeout() }}
      </p>

      <p v-if="showWinner" class="text-16" data-results-winner>
        {{ winnerText }}
      </p>

      <HeroFrame v-if="avatar" :src="avatar.src" :name="avatar.name" />
    </div>

    <MatchStats :results="props.results" :ids="props.ids" />

    <template #footer>
      <AButton v-if="canWatch" variant="primary" data-results-watch @click="emit('watch')">
        {{ HINTS.results.watch() }}
      </AButton>

      <AButton
        :variant="canWatch ? 'secondary' : 'primary'"
        data-results-leave
        @click="emit('leave')"
      >
        {{ HINTS.results.leave() }}
      </AButton>
    </template>
  </AModal>
</template>

<script setup>
// Итоги партии: поражение, «поражение = конец партии» и итог одним окном
import AModal from '~/components/atoms/AModal.vue';
import AButton from '~/components/atoms/AButton.vue';
import HeroFrame from '~/components/molecules/game/finish/HeroFrame.vue';
import MatchStats from '~/components/molecules/game/finish/MatchStats.vue';
import { HINTS } from '#shared/constants/hints.js';
import { useHeroArt } from '~/composables/api/heroes.js';
import { ownerLabelOf } from '~/composables/game/useGameOver.js';
import { WINDOWS } from '~/composables/game/useGameOverState.js';

/**
 * Окно поражения и окно итога — один экран с режимом (`WINDOWS`): различаются тем, кого показать,
 * что написать в заголовке и сколько кнопок дать. Мимо кнопок окно не закрывается: оверлей, `Esc` и
 * меню партии выключены — оно говорит игроку, что партия за него кончилась
 * (`app/composables/game/useGameOver.js`, `.docs/game-screen.md`, «Итоги партии»).
 */
const props = defineProps({
  open: { type: Boolean, default: false },
  mode: { type: String, default: '' },
  results: { type: Object, default: null },
  ids: { type: Array, default: () => [] },
  hero: { type: Object, default: null },
  winner: { type: Object, default: null },
  timeout: { type: Boolean, default: false },
  canWatch: { type: Boolean, default: false },
});

const emit = defineEmits(['watch', 'leave']);

const { nameOf, imageOf, artOf } = useHeroArt();

const heroNameOf = entry => entry?.heroName ?? nameOf(entry?.heroId) ?? String(entry?.heroId ?? '');

const isDefeat = computed(
  () => props.mode === WINDOWS.defeat || props.mode === WINDOWS.defeatFinal,
);

// «Смотреть партию» есть только в окне поражения: там партия ещё идёт, и досмотр — осмысленный выбор
const canWatch = computed(() => props.mode === WINDOWS.defeat && props.canWatch);

const showTimeout = computed(() => isDefeat.value && props.timeout);

// в итоге победитель назван заголовком, поэтому отдельная строка нужна только «поражению = концу»
const showWinner = computed(() => props.mode === WINDOWS.defeatFinal && props.winner != null);

const title = computed(() => {
  if (!props.mode) return '';
  if (isDefeat.value) return HINTS.results.defeat();

  const winner = props.winner;
  if (!winner) return HINTS.finished.finished({ name: null });
  if (winner.isMine) return HINTS.results.victory();
  return HINTS.results.winnerLoud({ hero: heroNameOf(winner), owner: ownerLabelOf(winner) });
});

const winnerText = computed(() => {
  const winner = props.winner;
  if (!winner) return '';
  return HINTS.results.winner({ hero: heroNameOf(winner), owner: ownerLabelOf(winner) });
});

// кадр настроения: у поражения — мой последний павший герой, у итога — победитель (может быть чужой)
const avatar = computed(() => {
  const hero = isDefeat.value ? props.hero : props.winner;
  if (!hero) return null;

  const name = hero.heroName ?? hero.name ?? nameOf(hero.heroId);
  return {
    src:
      artOf(hero.heroId, isDefeat.value ? 'defeat' : 'victory') ??
      hero.portrait ??
      hero.image ??
      imageOf(hero.heroId) ??
      '',
    name: name ?? String(hero.heroId ?? ''),
  };
});
</script>
